const { GoogleGenerativeAI } = require('@google/generative-ai');

// 90 seconds — long enough to be realistic, short enough for a live demo
const ESCALATION_TIMEOUT_MS = 90 * 1000;

class EscalationAgent {
  constructor(io) {
    this.io = io;
    this.timers = new Map();
    this.genAI = process.env.GEMINI_API_KEY
      ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
      : null;
  }

  _log(line) {
    console.log(`[ESCALATION] ${line}`);
    this.io.emit('agent_log', { line: `> [ESCALATION] ${line}`, timestamp: new Date().toISOString() });
  }

  arm(zone, allZones, firstResponse) {
    const { zone_id } = zone;
    if (this.timers.has(zone_id)) return;

    this._log(`Escalation watch armed for ${zone_id} — fires in ${ESCALATION_TIMEOUT_MS / 1000}s if unresolved`);

    const timer = setTimeout(async () => {
      await this._escalate(zone, allZones, firstResponse);
    }, ESCALATION_TIMEOUT_MS);

    this.timers.set(zone_id, timer);
  }

  disarm(zone_id) {
    const timer = this.timers.get(zone_id);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(zone_id);
      this._log(`${zone_id} resolved — escalation disarmed`);
    }
  }

  async _escalate(zone, allZones, firstResponse) {
    const { zone_id } = zone;
    this.timers.delete(zone_id);

    this._log(`${zone_id} UNRESOLVED after ${ESCALATION_TIMEOUT_MS / 1000}s — calling Escalation Agent`);

    let report;
    if (this.genAI) {
      this._log('Calling Escalation Agent (Gemini)...');
      report = await this._callGemini(zone, allZones, firstResponse);
    } else {
      report = this._fallback(zone);
    }

    this._log(`Escalation dispatched: ${report.crowd_control_mode}`);

    this.io.emit('escalation_alert', {
      type: 'escalation_alert',
      zone_id,
      ...report,
      timestamp: new Date().toISOString(),
    });
  }

  async _callGemini(zone, allZones, firstResponse) {
    const adjacentStatus = allZones
      .filter((z) => zone.adjacentZones?.includes(z.id))
      .map((z) => ({ id: z.id, density: Math.round(z.density) }));

    const prompt = `CRITICAL ESCALATION: Stadium crowd incident NOT resolved after ${ESCALATION_TIMEOUT_MS / 1000} seconds.

Zone: ${zone.zone_id}
Initial runbook response: ${JSON.stringify(firstResponse)}
Adjacent zone densities now: ${JSON.stringify(adjacentStatus)}

The initial response FAILED. Provide emergency escalation protocol.
Respond ONLY in valid JSON — no markdown, no text outside JSON:
{
  "escalation_level": "CRITICAL",
  "escalation_action": "one sentence — immediate emergency action required now",
  "emergency_services": true or false,
  "crowd_control_mode": "LOCKDOWN" or "EVACUATION" or "DIVERSION",
  "pa_announcement": "exact PA text — calm but urgent, plain English, under 20 words",
  "estimated_additional_minutes": number
}`;

    try {
      const model = this.genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });
      const result = await model.generateContent({
        systemInstruction:
          'You are an emergency crowd safety escalation system. Respond ONLY in valid JSON. No markdown.',
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
      });

      const raw = result.response.text().trim().replace(/```json\n?|\n?```/g, '');
      return JSON.parse(raw);
    } catch (err) {
      console.error('[ESCALATION] Gemini error:', err.message);
      return this._fallback(zone);
    }
  }

  _fallback(zone) {
    return {
      escalation_level: 'CRITICAL',
      escalation_action: `Deploy all security to ${zone.zone_id} and activate PA diversion immediately`,
      emergency_services: true,
      crowd_control_mode: 'DIVERSION',
      pa_announcement: 'Please use alternate exits. Gates 1, 3, and 9 are open with no queues.',
      estimated_additional_minutes: 10,
      source: 'fallback',
    };
  }
}

module.exports = EscalationAgent;
