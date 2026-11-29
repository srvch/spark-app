import { useEffect, useRef, useState } from 'react';
import { getToken } from './api';
import { API_URL } from './config';
import type { ChatMessage } from './types';

export type ChatEvent = { type: 'message'; message: ChatMessage } | { type: 'hidden'; id: string };

const PING_MS = 25_000;
const MAX_BACKOFF_MS = 30_000;
// Close codes the server uses for "don't bother reconnecting": bad token, or not a member.
const GIVE_UP_CODES = new Set([4001, 4003]);

/**
 * Keeps a live socket open to a Spark's chat. Events arrive as they happen; the screen keeps polling
 * as a safety net when the socket is down. Returns whether the socket is currently live.
 */
export function useChatSocket(sparkId: string, onEvent: (e: ChatEvent) => void): boolean {
  const [live, setLive] = useState(false);
  const handler = useRef(onEvent);
  handler.current = onEvent;

  useEffect(() => {
    let alive = true;
    let ws: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let ping: ReturnType<typeof setInterval> | undefined;
    let attempt = 0;

    const connect = async () => {
      const token = await getToken();
      if (!alive || !token) return;
      ws = new WebSocket(`${API_URL.replace(/^http/, 'ws')}/sparks/${sparkId}/chat/ws`);
      ws.onopen = () => ws?.send(JSON.stringify({ type: 'auth', token }));
      ws.onmessage = (e) => {
        let frame: { type?: string };
        try {
          frame = JSON.parse(String(e.data));
        } catch {
          return;
        }
        if (frame.type === 'ready') {
          attempt = 0;
          setLive(true);
          clearInterval(ping);
          ping = setInterval(() => ws?.send(JSON.stringify({ type: 'ping' })), PING_MS);
        } else if (frame.type === 'message' || frame.type === 'hidden') {
          handler.current(frame as ChatEvent);
        }
      };
      ws.onclose = (e) => {
        setLive(false);
        clearInterval(ping);
        if (!alive || GIVE_UP_CODES.has(e.code)) return;
        const wait = Math.min(1000 * 2 ** attempt, MAX_BACKOFF_MS);
        attempt += 1;
        retry = setTimeout(() => void connect(), wait);
      };
    };

    void connect();
    return () => {
      alive = false;
      clearTimeout(retry);
      clearInterval(ping);
      ws?.close();
    };
  }, [sparkId]);

  return live;
}
