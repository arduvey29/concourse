/**
 * Postmortem Agent
 *
 * Fires when a circuit breaker transitions HALF_OPEN → CLOSED for a zone
 * (i.e., the zone has recovered). Loads the most recent active incident for
 * the zone, generates a post-mortem report via Gemini 1.5 Pro (or a local
 * fallback), persists updated incident data, optionally appends a new AI-
 * suggested runbook, and emits a `postmortem_complete` Socket.io event.
 */

const { GoogleGenerativeAI } = require('@google/generative-ai');
const fs = require('fs');
const path = require('path');
const { updateIncident, writeRunbook } = require('../lib/firestore');

const RUNBOOKS_PATH = path.join(__dirname, '../knowledge-base/runbooks.json');
const INCIDENTS_PATH = path.join(__dirname, '../knowledge-base/past-incidents.json');

function loadRunbooks() {
  try {
    return JSON.parse(fs.readFileSync(RUNBOOKS_PATH, 'utf-8'));
  } catch {
    return [];
  }
}

function saveRunbooks(runbooks) {
  fs.writeFileSync(RUNBOOKS_PATH, JSON.stringify(runbooks, null, 2));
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

class PostmortemAgent {
  constructor(io) {
    this.io = io;
    this.genAI = process.env.GEMINI_API_KEY
      ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
      : null;

    if (!this.genAI) {
      console.log('[POSTMORTEM] GEMINI_API_KEY not set — fallback mode active');
    }
  }

  _log(line) {
    console.log(`[POSTMORTEM] ${line}`);
    this.io.emit('agent_log', { line: `> ${line}`, timestamp: new Date().toISOString() });
  }

  async handle(zone_id) {
    try {
      // 1. Load past incidents
      const incidents = loadIncidents();

      // 2. Find the most recent active incident for this zone_id
      //    "Most recent" = latest opened_at among all active entries for zone_id
      const activeIncidents = incidents.filter(
        (inc) => inc.zone_id === zone_id && inc.status === 'active'
      );

      if (activeIncidents.length === 0) {
        this._log(`No active incident for ${zone_id} — skipping`);
        return;
      }

      // Sort descending by opened_at and take the most recent
      activeIncidents.sort((a, b) => Date.parse(b.opened_at) - Date.parse(a.opened_at));
      const incident = activeIncidents[0];

      // 3. Compute duration
      const durationMinutes = (Date.now() - Date.parse(incident.opened_at)) / 60000;

      this._log(`Generating post-mortem for ${incident.incident_id} in zone ${zone_id}`);

      // 4. Generate the postmortem report
      let report;
      if (this.genAI) {
        this._log('Calling Postmortem Agent (Gemini)...');
        report = await this._callGemini(incident, durationMinutes);
      } else {
        this._log('Gemini unavailable — using fallback report');
        report = this._fallbackReport(incident, durationMinutes);
      }

      // 5. Update the incident in past-incidents.json
      const now = new Date().toISOString();
      const updatedIncidents = incidents.map((inc) => {
        if (inc.incident_id === incident.incident_id) {
          return {
            ...inc,
            status: 'resolved',
            closed_at: now,
            postmortem: report,
          };
        }
        return inc;
      });
      saveIncidents(updatedIncidents);

      // Sync resolved status to Firestore (non-blocking)
      updateIncident(incident.incident_id, {
        status: 'resolved',
        closed_at: now,
        postmortem: report,
      });

      // 6. Optionally append a new AI-suggested runbook
      let runbookCount;
      if (report.new_runbook_suggested && report.new_runbook) {
        const existingRunbooks = loadRunbooks();

        const maxId = existingRunbooks.reduce((max, rb) => {
          const n = parseInt(rb.id.replace('RB', ''), 10);
          return n > max ? n : max;
        }, 0);
        const newId = `RB${String(maxId + 1).padStart(3, '0')}`;

        const newRunbook = {
          ...report.new_runbook,
          id: newId,
        };

        existingRunbooks.push(newRunbook);
        saveRunbooks(existingRunbooks);
        writeRunbook(newRunbook); // persist new runbook to Firestore
        runbookCount = existingRunbooks.length;

        this._log(`New runbook appended: ${newId}`);
      } else {
        runbookCount = loadRunbooks().length;
      }

      // 7. Emit postmortem_complete event
      const event = {
        type: 'postmortem_complete',
        ...report,
        runbook_count: runbookCount,
        timestamp: now,
      };
      this.io.emit('postmortem_complete', event);

      // 8. Final log
      this._log(`Incident ${incident.incident_id} resolved. Runbook count: ${runbookCount}`);
    } catch (err) {
      console.error(`[POSTMORTEM] Error handling zone ${zone_id}:`, err.message);
    }
  }

  async _callGemini(incident, durationMinutes) {
    const userPrompt = `Generate a post-mortem for this resolved stadium incident. Respond in JSON only.
{
  "incident_id": string,
  "zone": string,
  "duration_minutes": number,
  "runbook_used": string,
  "what_happened": "2 sentences, plain English",
  "what_worked": "1 sentence",
  "lessons_learned": "1 sentence",
  "new_runbook_suggested": boolean,
  "new_runbook": { "id": string, "type": string, "trigger": string, "steps": [array], "source": "AI-generated post-mortem", "avg_resolution_minutes": number, "success_rate": 0.75 } or null
}
Incident data: ${JSON.stringify(incident)}
Duration: ${durationMinutes.toFixed(1)} minutes`;

    try {
      const model = this.genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });

      const result = await model.generateContent({
        systemInstruction:
          'You are a post-incident analyst for stadium crowd safety. Respond ONLY in valid JSON. No markdown. No text outside JSON.',
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      });

      const raw = result.response.text().trim().replace(/```json\n?|\n?```/g, '');
      try {
        return JSON.parse(raw);
      } catch (parseErr) {
        console.error('[POSTMORTEM] JSON parse failed:', parseErr.message, '| raw:', raw.slice(0, 200));
        return this._fallbackReport(incident, durationMinutes);
      }
    } catch (err) {
      console.error('[POSTMORTEM] Gemini error — using fallback:', err.message);
      return this._fallbackReport(incident, durationMinutes);
    }
  }

  _fallbackReport(incident, durationMinutes) {
    return {
      incident_id: incident.incident_id,
      zone: incident.zone_id,
      duration_minutes: Math.round(durationMinutes),
      runbook_used: incident.runbook_used,
      what_happened: `Zone ${incident.zone_id} experienced elevated crowd density triggering the circuit breaker. The runbook ${incident.runbook_used} was executed and density returned to normal levels.`,
      what_worked: `Runbook ${incident.runbook_used} steps were effective in reducing density.`,
      lessons_learned:
        'Monitor adjacent zones for cascading effects during future incidents.',
      new_runbook_suggested: false,
      new_runbook: null,
      source: 'fallback',
    };
  }
}

module.exports = PostmortemAgent;
