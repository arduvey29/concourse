import { useState, useEffect, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';

const SOCKET_URL = import.meta.env.DEV ? 'http://localhost:3001' : window.location.origin;

/**
 * useWebSocket — connects to Concourse backend via Socket.io
 * Listens for: zone_update, circuit_state, incident_response, postmortem_complete
 * Returns:   { zones, incidents, circuitStates, latestPostmortem, connected }
 */
export default function useWebSocket() {
  const socketRef = useRef(null);
  const [connected, setConnected] = useState(false);
  const [zones, setZones] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [circuitStates, setCircuitStates] = useState({});
  const [latestPostmortem, setLatestPostmortem] = useState(null);
  const [postmortems, setPostmortems] = useState([]);
  const [runbookCount, setRunbookCount] = useState(5);
  const [agentLogs, setAgentLogs] = useState([]);
  const [escalationAlerts, setEscalationAlerts] = useState([]);

  useEffect(() => {
    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
      reconnectionDelay: 2000,
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      console.log('[WS] Connected:', socket.id);
      setConnected(true);
    });

    socket.on('disconnect', () => {
      console.log('[WS] Disconnected');
      setConnected(false);
    });

    // --- Core events ---
    socket.on('zone_update', (data) => {
      setZones(data);
    });

    socket.on('circuit_state', (data) => {
      setCircuitStates((prev) => ({
        ...prev,
        [data.zone_id]: data,
      }));
    });

    socket.on('incident_response', (data) => {
      setIncidents((prev) => [data, ...prev]);
    });

    socket.on('postmortem_complete', (data) => {
      setPostmortems((prev) => [data, ...prev]);
      setLatestPostmortem(data);
      setRunbookCount(data.runbook_count);
    });

    socket.on('agent_log', (data) => {
      setAgentLogs((prev) => [...prev, data].slice(-50));
    });

    socket.on('escalation_alert', (data) => {
      setEscalationAlerts((prev) => [data, ...prev]);
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  return { zones, incidents, circuitStates, latestPostmortem, postmortems, runbookCount, agentLogs, escalationAlerts, connected };
}
