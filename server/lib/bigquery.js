let BigQuery;
try {
  ({ BigQuery } = require('@google-cloud/bigquery'));
} catch {
  // package not yet installed — analytics disabled until npm install
}

let _bq = null;
let _initialized = false;

function getBq() {
  if (_initialized) return _bq;
  _initialized = true;

  if (!BigQuery || !process.env.GOOGLE_CLOUD_PROJECT || !process.env.BIGQUERY_DATASET) {
    console.log('[BigQuery] Not configured — analytics writes disabled');
    return null;
  }

  try {
    _bq = new BigQuery({ projectId: process.env.GOOGLE_CLOUD_PROJECT });
    console.log('[BigQuery] Client initialized — dataset:', process.env.BIGQUERY_DATASET);
  } catch (err) {
    console.warn('[BigQuery] Init failed:', err.message);
  }
  return _bq;
}

async function logIncident(incident) {
  const bq = getBq();
  if (!bq) return;

  const dataset = process.env.BIGQUERY_DATASET;
  try {
    await bq.dataset(dataset).table('incidents').insert([
      {
        incident_id: incident.incident_id,
        zone_id: incident.zone_id,
        density_at_trigger: incident.density_at_trigger,
        runbook_used: incident.runbook_used,
        severity: incident.agent_response?.severity || 'UNKNOWN',
        opened_at: incident.opened_at,
        inserted_at: new Date().toISOString(),
      },
    ]);
  } catch (err) {
    console.warn('[BigQuery] logIncident failed:', err.message);
  }
}

async function logZoneTick(zones) {
  const bq = getBq();
  if (!bq) return;

  const dataset = process.env.BIGQUERY_DATASET;
  const ts = new Date().toISOString();
  try {
    const rows = zones.map((z) => ({
      zone_id: z.id,
      density: z.density,
      velocity: z.velocity,
      recorded_at: ts,
    }));
    await bq.dataset(dataset).table('zone_readings').insert(rows);
  } catch {
    // high-frequency — silently drop
  }
}

module.exports = { getBq, logIncident, logZoneTick };
