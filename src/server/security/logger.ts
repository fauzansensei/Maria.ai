import crypto from 'crypto';
import { redact, redactDeep } from './redact.ts';

export type SecurityEvent =
  | 'auth_failed'
  | 'rate_limited'
  | 'bad_input'
  | 'input_too_large'
  | 'injection_flagged'
  | 'injection_blocked'
  | 'canary_leak'
  | 'output_sanitized'
  | 'cyber_attack_blocked'
  | 'cyber_rule_learned'
  | 'quarantine_applied'
  | 'posture_changed'
  | 'handler_error'
  | 'request_ok';

export interface SecurityLogEntry {
  ts: number;
  t: string;
  event: string;
  level: 'info' | 'warn' | 'error';
  uid?: string;
  ip?: string;
  actor?: string;
  detail?: string;
  meta?: Record<string, unknown>;
}

type SecuritySink = (entry: SecurityLogEntry) => void;

let activeSink: SecuritySink = (entry) => {
  const line = JSON.stringify(entry);
  if (entry.level === 'error') console.error(line);
  else if (entry.level === 'warn') console.warn(line);
  else console.info(line);
};

/** Connect external telemetry / SIEM pipeline: setSecuritySink((entry) => siem.log(entry)) */
export function setSecuritySink(fn: SecuritySink): void {
  activeSink = fn;
}

export function hashId(value: string): string {
  const salt = process.env.LOG_SALT || '';
  return crypto
    .createHash('sha256')
    .update(salt + (value || 'anon'))
    .digest('hex')
    .slice(0, 12);
}

export const safeHashId = hashId;

export function securityLog(
  event: SecurityEvent | string,
  meta: {
    uid?: string;
    ip?: string;
    detail?: string;
    level?: 'info' | 'warn' | 'error';
    extra?: Record<string, unknown>;
  } = {}
): void {
  try {
    const level =
      meta.level ||
      (event === 'handler_error'
        ? 'error'
        : event === 'request_ok'
        ? 'info'
        : 'warn');

    const entry: SecurityLogEntry = {
      ts: Date.now(),
      t: new Date().toISOString(),
      event,
      level,
      ...(meta.uid ? { uid: hashId(meta.uid) } : {}),
      ...(meta.ip ? { ip: hashId(meta.ip) } : {}),
      ...(meta.detail ? { detail: redact(meta.detail).slice(0, 240) } : {}),
      ...(meta.extra ? { meta: redactDeep(meta.extra) } : {}),
    };
    activeSink(entry);
  } catch {
    // Logging must never disrupt active requests
  }
}

export function safeLog(
  event: string,
  actorKey: string,
  meta: Record<string, unknown> = {},
  level: 'info' | 'warn' | 'error' = 'info'
): void {
  try {
    const cleanedMeta = redactDeep(meta);
    const entry: SecurityLogEntry = {
      ts: Date.now(),
      t: new Date().toISOString(),
      event,
      level,
      actor: actorKey.startsWith('u:') || actorKey.startsWith('g:') ? actorKey : hashId(actorKey),
      meta: cleanedMeta,
    };
    activeSink(entry);
  } catch {
    // Logging must never disrupt active requests
  }
}
