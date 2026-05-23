/**
 * Incident Commander Agent
 *
 * Fires when a circuit breaker transitions to OPEN.
 * Scores runbooks, calls Gemini 1.5 Pro once, emits incident_response,
 * and persists the incident to past-incidents.json.
 * Falls back to the highest-scoring runbook if Gemini is unavailable.
 */

const { GoogleGenerativeAI } = require('@google/generative-ai');
const fs = require('fs');
const path = require('path');
const { writeIncident } = require('../lib/firestore');
const { logIncident } = require('../lib/bigquery');

const RUNBOOKS_PATH = path.join(__dirname, '../knowledge-base/runbooks.json');
const INCIDENTS_PATH = path.join(__dirname, '../knowledge-base/past-incidents.json');

function loadRunbooks() {
  return JSON.parse(fs.readFileSync(RUNBOOKS_PATH, 'utf-8'));
}

function loadIncidents() {
  try {
    return JSON.parse(fs.readFileSync(INCIDENTS_PATH, 'utf-8'));
  } catch {
    return [];
  }
}

function saveIncidents(incidents) {
  fs.writeFileSync(INCIDENTS_PATH, JSON.stringify(incidents, null, 2));
}

/**
 * Score all runbooks for relevance to the incident.
 * - Exact type match: +10
 * - Keyword overlap with trigger field: +2 per keyword
 */
function scoreRunbooks(runbooks, zone, allZones) {
  const { zone_id, density, adjacentZones = [], velocity } = zone;

  const highAdjacentCount = allZones.filter(
    (z) => adjacentZones.includes(z.id) && z.density > 70
  ).length;

  const incidentType = highAdjacentCount >= 2 ? 'cascade_overflow' : 'gate_overflow';

  const descWords = new Set(
    `${zone_id} density ${Math.round(density)} velocity ${velocity} ${adjacentZones.join(' ')}`
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 2)
  );

  return runbooks
    .map((rb) => {
      let score = 0;
      if (rb.type === incidentType) score += 10;
      rb.trigger
        .toLowerCase()
        .split(/\W+/)
        .filter((w) => w.length > 2)
        .forEach((word) => {
          if (descWords.has(word)) score += 2;
        });
      return { ...rb, score };
    })
    .sort((a, b) => b.score - a.score);
}

class IncidentCommander {
  constructor(io, escalationAgent = null) {
    this.io = io;
    this.escalationAgent = escalationAgent;
    this.activeZones = new Set();
    this.genAI = process.env.GEMINI_API_KEY
      ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
      : null;

    if (!this.genAI) {
      console.log('[AGENT] GEMINI_API_KEY not set — fallback mode active');
    }
  }

  _log(line) {
    console.log(`[AGENT] ${line}`);
    this.io.emit('agent_log', { line: `> ${line}`, timestamp: new Date().toISOString() });
  }

  async handle(zone, allZones) {
    const { zone_id, density } = zone;

    if (this.activeZones.has(zone_id)) return;
    this.activeZones.add(zone_id);

    try {
      this._log(`Incident detected: ${zone_id} at ${density.toFixed(1)}%`);
      this._log('Querying RAG knowledge base...');

      const runbooks = loadRunbooks();
      const scored = scoreRunbooks(runbooks, zone, allZones);
      const top3 = scored.slice(0, 3);

      this._log(
        `Found ${top3[0].id} (success_rate: ${top3[0].success_rate}) — score ${top3[0].score}`
      );

      let agentResponse;

      if (this.genAI) {
        this._log('Calling Incident Commander Agent...');
        agentResponse = await this._callGemini(zone, top3);
      } else {
        this._log('Gemini unavailable — using fallback runbook');
        agentResponse = this._fallbackResponse(top3[0]);
      }

      this._log('Agent response received. Executing.');

      const event = {
        type: 'incident_response',
        ...agentResponse,
        zone_id,
        timestamp: new Date().toISOString(),
      };

      this.io.emit('incident_response', event);

      const incidentDoc = {
        incident_id: `INC_${Date.now()}`,
        zone_id,
        density_at_trigger: density,
        runbook_used: agentResponse.runbook_id,
        agent_response: agentResponse,
        status: 'active',
        opened_at: new Date().toISOString(),
        closed_at: null,
      };

      const incidents = loadIncidents();
      incidents.push(incidentDoc);
      saveIncidents(incidents);

      // Persist to Firestore + BigQuery (non-blocking, graceful fallback)
      writeIncident(incidentDoc);
      logIncident(incidentDoc);

      // Arm escalation agent — fires after 90s if zone is still OPEN
      if (this.escalationAgent) {
        this.escalationAgent.arm(zone, allZones, agentResponse);
      }
    } catch (err) {
      console.error(`[AGENT] Error handling ${zone_id}:`, err.message);
    }
  }

  async _callGemini(zone, top3Runbooks) {
    const { zone_id, density, adjacentZones = [], velocity } = zone;

    const model = this.genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });

    const userPrompt = `INCIDENT DETECTED
Zone: ${zone_id}
Current density: ${density}%
Adjacent zones: ${JSON.stringify(adjacentZones)}
Crowd velocity: ${velocity}
Matching runbooks: ${JSON.stringify(top3Runbooks)}

Respond with exactly this structure (valid JSON only, no markdown, no text outside JSON):
{
  "severity": "HIGH",
  "immediate_action": "one sentence action",
  "runbook_id": "RB001",
  "runbook_steps": ["step1", "step2", "step3", "step4"],
  "escalate_if": "condition string",
  "estimated_resolution": "X minutes",
  "human_message": "plain English, no jargon, calm tone"
}`;

    try {
      const result = await model.generateContent({
        systemInstruction:
          'You are an autonomous stadium incident commander. Respond ONLY in valid JSON. No markdown. No text outside JSON.',
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      });

      const raw = result.response.text().trim().replace(/```json\n?|\n?```/g, '');
      return JSON.parse(raw);
    } catch (err) {
      console.error('[AGENT] Gemini error — using fallback:', err.message);
      return this._fallbackResponse(top3Runbooks[0]);
    }
  }

  _fallbackResponse(runbook) {
    return {
      severity: 'HIGH',
      immediate_action: runbook.steps[0],
      runbook_id: runbook.id,
      runbook_steps: runbook.steps,
      escalate_if: 'density remains above 80% after 5 minutes',
      estimated_resolution: `${runbook.avg_resolution_minutes} minutes`,
      human_message:
        'Your gate area is busier than usual right now. Please follow staff directions to the nearest available exit.',
      source: 'fallback',
    };
  }

  resolve(zone_id) {
    this.activeZones.delete(zone_id);
    if (this.escalationAgent) {
      this.escalationAgent.disarm(zone_id);
    }
    this._log(`${zone_id} resolved — ready for new incidents`);
  }
}

module.exports = IncidentCommander;
