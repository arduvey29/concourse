const { Firestore } = require('@google-cloud/firestore');

let _db = null;
let _initialized = false;

function getDb() {
  if (_initialized) return _db;
  _initialized = true;

  if (!process.env.GOOGLE_CLOUD_PROJECT) {
    console.log('[Firestore] GOOGLE_CLOUD_PROJECT not set — JSON fallback active');
    return null;
  }

  try {
    _db = new Firestore({
      projectId: process.env.GOOGLE_CLOUD_PROJECT,
      databaseId: process.env.FIRESTORE_DATABASE || '(default)',
    });
    console.log('[Firestore] Connected — project:', process.env.GOOGLE_CLOUD_PROJECT);
  } catch (err) {
    console.warn('[Firestore] Init failed:', err.message, '— JSON fallback active');
  }
  return _db;
}

async function writeIncident(incident) {
  const db = getDb();
  if (!db) return;
  try {
    await db.collection('incidents').doc(incident.incident_id).set(incident);
  } catch (err) {
    console.warn('[Firestore] writeIncident failed:', err.message);
  }
}

async function updateIncident(incident_id, updates) {
  const db = getDb();
  if (!db) return;
  try {
    await db.collection('incidents').doc(incident_id).update(updates);
  } catch (err) {
    console.warn('[Firestore] updateIncident failed:', err.message);
  }
}

async function writeRunbook(runbook) {
  const db = getDb();
  if (!db) return;
  try {
    await db.collection('runbooks').doc(runbook.id).set(runbook);
  } catch (err) {
    console.warn('[Firestore] writeRunbook failed:', err.message);
  }
}

async function writeZoneReading(zone) {
  const db = getDb();
  if (!db) return;
  try {
    await db
      .collection('zones')
      .doc(zone.id)
      .collection('readings')
      .add({ density: zone.density, velocity: zone.velocity, ts: Firestore.Timestamp.now() });
  } catch {
    // high-frequency write — silently drop if unavailable
  }
}

module.exports = { getDb, writeIncident, updateIncident, writeRunbook, writeZoneReading };
