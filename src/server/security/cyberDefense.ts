import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Request } from 'express';
import { extractClientIp, type VerifiedCallerContext } from './auth.ts';
import { scanInput, shouldBlockOnInjection } from './injection.ts';
import { hashId, securityLog } from './logger.ts';
import { redact } from './redact.ts';

export type CyberAttackCategory =
  | 'sqli_nosqli'
  | 'xss_proto_pollution'
  | 'path_traversal_rce'
  | 'scanner_probe'
  | 'ssrf_probe'
  | 'prompt_injection'
  | 'auth_bruteforce'
  | 'flood_anomaly';

export type DefensePosture = 'normal' | 'elevated' | 'lockdown';

export type LearnedSignatureKind = 'path' | 'user_agent' | 'payload_token' | 'ngram_hash';

export interface LearnedSignatureRule {
  id: string;
  kind: LearnedSignatureKind;
  value: string;
  displayValue: string;
  category: CyberAttackCategory;
  weight: number;
  hits: number;
  autoBlock: boolean;
  createdAt: number;
  lastMatchedAt: number;
  expiresAt: number;
}

interface CandidateObservation {
  key: string;
  kind: LearnedSignatureKind;
  value: string;
  displayValue: string;
  category: CyberAttackCategory;
  count: number;
  actors: string[];
  firstSeenAt: number;
  lastSeenAt: number;
}

interface RiskProfile {
  key: string;
  riskScore: number;
  strikes: number;
  quarantineUntil: number;
  quarantineCount: number;
  lastIncidentAt: number;
  lastDecayAt: number;
  categories: Partial<Record<CyberAttackCategory, number>>;
}

interface PersistedDefenseState {
  version: number;
  policyVersion: number;
  posture: DefensePosture;
  postureUpdatedAt: number;
  lastEvolvedAt: number;
  totalThreatsBlocked: number;
  totalIncidentsLearned: number;
  categoryCounts: Record<CyberAttackCategory, number>;
  recentIncidentTimestamps: number[];
  actorProfiles: Record<string, RiskProfile>;
  subnetProfiles: Record<string, RiskProfile>;
  learnedSignatures: LearnedSignatureRule[];
  candidateObservations: CandidateObservation[];
}

export interface HttpInspectionResult {
  blocked: boolean;
  statusCode: number;
  reason?: string;
  category?: CyberAttackCategory;
  riskScore: number;
  posture: DefensePosture;
  rateLimitMultiplier: number;
  learnedNewRule: boolean;
  retryAfterSec?: number;
}

export interface CyberDefenseStatusSnapshot {
  autoUpdateEnabled: boolean;
  posture: DefensePosture;
  rateLimitMultiplier: number;
  policyVersion: number;
  totalThreatsBlocked: number;
  totalIncidentsLearned: number;
  activeQuarantines: number;
  learnedRulesCount: number;
  lastEvolvedAt: number | null;
  categoryCounts: Record<CyberAttackCategory, number>;
  recentLearnedRules: Array<{
    id: string;
    kind: LearnedSignatureKind;
    pattern: string;
    category: CyberAttackCategory;
    hits: number;
    autoBlock: boolean;
    lastMatchedAt: number;
  }>;
}

const DEFAULT_PERSIST_FILE = path.join(os.tmpdir(), 'maria_cyber_defense_v1.json');
const MAX_ACTOR_PROFILES = 1000;
const MAX_SUBNET_PROFILES = 500;
const MAX_LEARNED_RULES = 250;
const MAX_CANDIDATES = 400;
const RISK_HALF_LIFE_MS = 15 * 60 * 1000;
const RULE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const FIVE_MIN_MS = 5 * 60 * 1000;

const QUARANTINE_DURATIONS_SEC = [
  5 * 60, // 5 minutes
  30 * 60, // 30 minutes
  2 * 60 * 60, // 2 hours
  24 * 60 * 60, // 24 hours
];

const EMPTY_CATEGORY_COUNTS = (): Record<CyberAttackCategory, number> => ({
  sqli_nosqli: 0,
  xss_proto_pollution: 0,
  path_traversal_rce: 0,
  scanner_probe: 0,
  ssrf_probe: 0,
  prompt_injection: 0,
  auth_bruteforce: 0,
  flood_anomaly: 0,
});

// High-confidence exploit path probes (never legitimately used in Maria SPA/API)
const SCANNER_PATH_RE =
  /(?:^|\/)(?:\.env(?:\.[a-z0-9_-]+)?|\.git(?:\/|$)|\.svn(?:\/|$)|\.hg(?:\/|$)|\.aws(?:\/|$)|\.ssh(?:\/|$)|\.htaccess|\.htpasswd|wp-login\.php|wp-admin(?:\/|$)|wp-content(?:\/|$)|xmlrpc\.php|phpmyadmin(?:\/|$)|pma(?:\/|$)|adminer\.php|cgi-bin(?:\/|$)|vendor\/phpunit|actuator(?:\/|$)|boaform(?:\/|$)|autodiscover\/autodiscover\.xml|server-status|debug\/default\/view|(?:backup|dump|db|database)\.sql(?:\.gz)?|config\.php|shell\.php|c99\.php|webshell)/i;

const HOSTILE_UA_TOKENS = [
  'sqlmap',
  'nikto',
  'nmap',
  'masscan',
  'nuclei',
  'gobuster',
  'dirbuster',
  'ffuf',
  'wfuzz',
  'acunetix',
  'nessus',
  'wpscan',
  'zgrab',
  'thc-hydra',
  'openvas',
  'burpsuite',
  'jaeles',
  'commix',
];

const COMMON_BROWSER_UA_TOKENS = new Set([
  'mozilla',
  'applewebkit',
  'chrome',
  'safari',
  'firefox',
  'edg',
  'mobile',
  'android',
  'iphone',
  'linux',
  'windows',
  'macintosh',
  'okhttp',
  'capacitor',
]);

const PATH_TRAVERSAL_RE =
  /(?:\.\.[\/\\]|%2e%2e[%2f%5c\/\\]|%252e%252e|\/etc\/passwd|\/etc\/shadow|\/proc\/self\/|\/windows\/win\.ini|\x00|%00)/i;

const SQLI_PATTERNS: RegExp[] = [
  /\bunion\s+(?:all\s+)?select\b/i,
  /(?:'|"|`)\s*(?:or|and)\s+(?:\d+\s*=\s*\d+|'[^']*'\s*=\s*'[^']*'|true|false)\b/i,
  /;\s*(?:drop|truncate|alter)\s+(?:table|database|schema)\b/i,
  /\b(?:waitfor\s+delay|pg_sleep\s*\(|sleep\s*\(\s*\d+\s*\)|benchmark\s*\(\s*\d+)/i,
  /\binformation_schema\.(?:tables|columns)\b/i,
  /\bxp_cmdshell\b/i,
];

const COMMAND_RCE_RE =
  /(?:;\s*(?:cat|ls|id|whoami|uname|curl|wget|nc|bash|sh|python|perl|php)\b|\$\((?:curl|wget|cat|id|bash|sh)\b|`(?:curl|wget|id|whoami|uname)[^`]*`|\|\s*(?:\/bin\/sh|\/bin\/bash|sh|bash)\b|powershell(?:\.exe)?\s+-(?:enc|encodedcommand)\b|cmd\.exe\s+\/c\b)/i;

const XSS_STRUCTURED_RE =
  /(?:<\s*script\b[^>]*>|javascript\s*:|vbscript\s*:|\bon(?:error|load|mouseover|focus|click)\s*=|<\s*iframe\b[^>]*\bsrc\s*=|\bdocument\.cookie\b)/i;

const SSRF_INDICATOR_RE =
  /(?:169\.254\.169\.254|metadata\.google\.internal|metadata\.azure|100\.100\.100\.200|\b(?:file|gopher|dict|ldap|tftp):\/\/)/i;

function extractSubnetPrefix(ip: string): string {
  const clean = (ip || '').trim().replace(/^::ffff:/i, '');
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(clean)) {
    const parts = clean.split('.');
    return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  }
  if (clean.includes(':')) {
    return `${clean.split(':').slice(0, 3).join(':')}::/48`;
  }
  return 'unknown-subnet';
}

function safeDecode(raw: string): string {
  let out = raw;
  for (let i = 0; i < 2; i++) {
    try {
      const dec = decodeURIComponent(out);
      if (dec === out) break;
      out = dec;
    } catch {
      break;
    }
  }
  return out;
}

function maskRulePattern(kind: LearnedSignatureKind, value: string): string {
  const safe = redact(value).replace(/[\r\n\t]+/g, ' ').trim();
  if (kind === 'ngram_hash') {
    return `sig:${safe.slice(0, 12)}`;
  }
  if (safe.length <= 32) return safe;
  return `${safe.slice(0, 22)}...${safe.slice(-6)}`;
}

function sanitizeEvidenceToken(raw: string): string {
  return redact(raw)
    .toLowerCase()
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 120);
}

/**
 * Recursively scans structured JSON payloads & query objects for:
 * - Prototype pollution keys (__proto__, constructor.prototype)
 * - NoSQL operator injection keys ($where, $gt, $ne, $regex, $expr, $function, etc.)
 * - Dangerous payload strings inside non-conversational fields
 */
function inspectObjectStructure(
  value: unknown,
  options: { skipConversationalText?: boolean; depth?: number; keyPath?: string } = {}
): {
  category?: CyberAttackCategory;
  reason?: string;
  evidenceToken?: string;
  severity: number;
} | null {
  const depth = options.depth || 0;
  if (depth > 8 || value == null) return null;

  if (typeof value === 'string') {
    if (options.skipConversationalText && options.keyPath && /(?:^|\.)(content|text|prompt|systemInstruction|userMemories)$/i.test(options.keyPath)) {
      // For conversational text, only block raw binary/OS traversal exploits or SSRF metadata indicators
      if (/\x00|%2e%2e%2f\/etc\/passwd/i.test(value)) {
        return {
          category: 'path_traversal_rce',
          reason: 'Muatan eksploitasi sistem file terdeteksi.',
          evidenceToken: 'nullbyte_or_passwd_probe',
          severity: 30,
        };
      }
      return null;
    }

    const decoded = safeDecode(value);
    if (PATH_TRAVERSAL_RE.test(decoded)) {
      return {
        category: 'path_traversal_rce',
        reason: 'Percobaan path traversal tidak diizinkan.',
        evidenceToken: decoded.match(PATH_TRAVERSAL_RE)?.[0] || '../',
        severity: 35,
      };
    }
    if (SSRF_INDICATOR_RE.test(decoded)) {
      return {
        category: 'ssrf_probe',
        reason: 'Akses ke alamat internal atau skema terlarang diblokir.',
        evidenceToken: decoded.match(SSRF_INDICATOR_RE)?.[0] || 'ssrf_probe',
        severity: 35,
      };
    }
    if (COMMAND_RCE_RE.test(decoded)) {
      return {
        category: 'path_traversal_rce',
        reason: 'Percobaan injeksi perintah sistem diblokir.',
        evidenceToken: decoded.match(COMMAND_RCE_RE)?.[0] || 'rce_cmd',
        severity: 40,
      };
    }
    if (SQLI_PATTERNS.some((re) => re.test(decoded))) {
      const matched = SQLI_PATTERNS.find((re) => re.test(decoded));
      return {
        category: 'sqli_nosqli',
        reason: 'Pola injeksi basis data terdeteksi dan diblokir.',
        evidenceToken: decoded.match(matched!)?.[0] || 'sqli',
        severity: 35,
      };
    }
    if (XSS_STRUCTURED_RE.test(decoded)) {
      return {
        category: 'xss_proto_pollution',
        reason: 'Pola skrip berbahaya terdeteksi pada parameter input.',
        evidenceToken: decoded.match(XSS_STRUCTURED_RE)?.[0] || '<script',
        severity: 30,
      };
    }
    return null;
  }

  if (Array.isArray(value)) {
    const limit = Math.min(value.length, 60);
    for (let i = 0; i < limit; i++) {
      const hit = inspectObjectStructure(value[i], {
        ...options,
        depth: depth + 1,
      });
      if (hit) return hit;
    }
    return null;
  }

  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const ownKeys = Object.getOwnPropertyNames(obj);
    for (const key of ownKeys) {
      if (key === '__proto__' || key === 'prototype') {
        return {
          category: 'xss_proto_pollution',
          reason: 'Upaya manipulasi prototipe objek diblokir.',
          evidenceToken: `proto_key:${key}`,
          severity: 45,
        };
      }
      if (key === 'constructor') {
        const inner = obj[key];
        if (inner && typeof inner === 'object' && ('prototype' in (inner as Record<string, unknown>))) {
          return {
            category: 'xss_proto_pollution',
            reason: 'Upaya manipulasi constructor prototype diblokir.',
            evidenceToken: 'constructor.prototype',
            severity: 45,
          };
        }
      }
      if (
        key.startsWith('$') &&
        /^\$(?:where|gt|gte|lt|lte|ne|nin|in|regex|expr|function|accumulator|or|and|nor|not|exists|type|elemMatch)$/i.test(
          key
        )
      ) {
        return {
          category: 'sqli_nosqli',
          reason: 'Operator kueri NoSQL tidak diizinkan dalam permintaan API.',
          evidenceToken: `nosql_op:${key.toLowerCase()}`,
          severity: 40,
        };
      }

      const nextPath = options.keyPath ? `${options.keyPath}.${key}` : key;
      const nested = inspectObjectStructure(obj[key], {
        ...options,
        depth: depth + 1,
        keyPath: nextPath,
      });
      if (nested) return nested;
    }
  }

  return null;
}

export class AdaptiveCyberDefenseEngine {
  private persistPath: string | null;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private state: PersistedDefenseState;
  private recentPayloadRepeats = new Map<string, { hash: string; count: number; lastSeenAt: number }>();

  constructor(options: { persistPath?: string | null } = {}) {
    this.persistPath = options.persistPath === undefined ? DEFAULT_PERSIST_FILE : options.persistPath;
    this.state = this.createEmptyState();
    this.loadFromDisk();
  }

  private createEmptyState(): PersistedDefenseState {
    return {
      version: 1,
      policyVersion: 1,
      posture: 'normal',
      postureUpdatedAt: Date.now(),
      lastEvolvedAt: 0,
      totalThreatsBlocked: 0,
      totalIncidentsLearned: 0,
      categoryCounts: EMPTY_CATEGORY_COUNTS(),
      recentIncidentTimestamps: [],
      actorProfiles: {},
      subnetProfiles: {},
      learnedSignatures: [],
      candidateObservations: [],
    };
  }

  private loadFromDisk(): void {
    if (!this.persistPath) return;
    try {
      if (!fs.existsSync(this.persistPath)) return;
      const raw = fs.readFileSync(this.persistPath, 'utf8');
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<PersistedDefenseState>;
      if (parsed && parsed.version === 1) {
        this.state = {
          ...this.createEmptyState(),
          ...parsed,
          categoryCounts: {
            ...EMPTY_CATEGORY_COUNTS(),
            ...(parsed.categoryCounts || {}),
          },
          recentIncidentTimestamps: Array.isArray(parsed.recentIncidentTimestamps)
            ? parsed.recentIncidentTimestamps.filter((n) => typeof n === 'number')
            : [],
          actorProfiles: parsed.actorProfiles && typeof parsed.actorProfiles === 'object' ? parsed.actorProfiles : {},
          subnetProfiles: parsed.subnetProfiles && typeof parsed.subnetProfiles === 'object' ? parsed.subnetProfiles : {},
          learnedSignatures: Array.isArray(parsed.learnedSignatures) ? parsed.learnedSignatures : [],
          candidateObservations: Array.isArray(parsed.candidateObservations) ? parsed.candidateObservations : [],
        };
        this.pruneExpiredState(Date.now());
      }
    } catch {
      // Ignore corrupt persisted defense state and rebuild cleanly
    }
  }

  private schedulePersist(): void {
    if (!this.persistPath || this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.flushPersistSync();
    }, 1200);
    if (typeof (this.persistTimer as any).unref === 'function') {
      (this.persistTimer as any).unref();
    }
  }

  public flushPersistSync(): void {
    if (!this.persistPath) return;
    try {
      const tmpPath = `${this.persistPath}.${process.pid}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.state), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmpPath, this.persistPath);
    } catch {
      // Persistence must never block request flow
    }
  }

  private decayProfile(profile: RiskProfile, now: number): void {
    const elapsed = Math.max(0, now - profile.lastDecayAt);
    if (elapsed > 15_000 && profile.riskScore > 0) {
      const factor = Math.pow(0.5, elapsed / RISK_HALF_LIFE_MS);
      profile.riskScore = Math.max(0, Number((profile.riskScore * factor).toFixed(2)));
    }
    profile.lastDecayAt = now;
  }

  private getOrCreateProfile(
    map: Record<string, RiskProfile>,
    key: string,
    maxSize: number,
    now: number
  ): RiskProfile {
    let profile = map[key];
    if (!profile) {
      const entries = Object.entries(map);
      if (entries.length >= maxSize) {
        entries.sort((a, b) => a[1].lastIncidentAt - b[1].lastIncidentAt);
        const removeCount = Math.max(1, Math.floor(maxSize * 0.15));
        for (let i = 0; i < removeCount && i < entries.length; i++) {
          delete map[entries[i][0]];
        }
      }
      profile = {
        key,
        riskScore: 0,
        strikes: 0,
        quarantineUntil: 0,
        quarantineCount: 0,
        lastIncidentAt: now,
        lastDecayAt: now,
        categories: {},
      };
      map[key] = profile;
    } else {
      this.decayProfile(profile, now);
    }
    return profile;
  }

  private pruneExpiredState(now: number): void {
    this.state.recentIncidentTimestamps = this.state.recentIncidentTimestamps.filter(
      (ts) => now - ts <= FIVE_MIN_MS
    );
    this.state.learnedSignatures = this.state.learnedSignatures.filter((r) => r.expiresAt > now);
    this.state.candidateObservations = this.state.candidateObservations.filter(
      (c) => now - c.lastSeenAt <= 60 * 60 * 1000
    );

    if (this.recentPayloadRepeats.size > 1200) {
      for (const [k, v] of this.recentPayloadRepeats.entries()) {
        if (now - v.lastSeenAt > 30_000) {
          this.recentPayloadRepeats.delete(k);
        }
      }
    }
  }

  private recomputePosture(now: number): void {
    this.pruneExpiredState(now);
    const recentCount = this.state.recentIncidentTimestamps.length;
    const activeQuarantines = this.countActiveQuarantines(now);

    let nextPosture: DefensePosture = 'normal';
    if (recentCount >= 25 || activeQuarantines >= 8) {
      nextPosture = 'lockdown';
    } else if (recentCount >= 8 || activeQuarantines >= 3) {
      nextPosture = 'elevated';
    }

    if (nextPosture !== this.state.posture) {
      const prev = this.state.posture;
      this.state.posture = nextPosture;
      this.state.postureUpdatedAt = now;
      this.state.lastEvolvedAt = now;
      this.state.policyVersion += 1;
      securityLog('posture_changed', {
        detail: `${prev}->${nextPosture}`,
        extra: { recentCount, activeQuarantines, policyVersion: this.state.policyVersion },
      });
    }
  }

  public getRateLimitMultiplier(rawIp?: string, now = Date.now()): number {
    this.recomputePosture(now);
    let multiplier =
      this.state.posture === 'lockdown' ? 0.45 : this.state.posture === 'elevated' ? 0.7 : 1.0;

    if (rawIp) {
      const ipHash = hashId(rawIp);
      const actor = this.state.actorProfiles[ipHash];
      if (actor) {
        this.decayProfile(actor, now);
        if (actor.riskScore >= 20) multiplier = Math.min(multiplier, 0.35);
        else if (actor.riskScore >= 10) multiplier = Math.min(multiplier, 0.6);
      }

      const subnetHash = hashId(extractSubnetPrefix(rawIp));
      const subnet = this.state.subnetProfiles[subnetHash];
      if (subnet) {
        this.decayProfile(subnet, now);
        if (subnet.riskScore >= 40) multiplier = Math.min(multiplier, 0.55);
      }
    }

    return multiplier;
  }

  private countActiveQuarantines(now: number): number {
    let count = 0;
    for (const profile of Object.values(this.state.actorProfiles)) {
      if (profile.quarantineUntil > now) count++;
    }
    return count;
  }

  public isQuarantined(
    rawIp: string,
    actorKey?: string,
    now = Date.now()
  ): { quarantined: boolean; retryAfterSec: number; riskScore: number; rateLimitMultiplier: number } {
    const ipHash = hashId(rawIp || 'unknown');
    const actor = this.state.actorProfiles[ipHash];
    let maxUntil = 0;
    let maxRisk = 0;

    if (actor) {
      this.decayProfile(actor, now);
      if (actor.quarantineUntil > now) {
        maxUntil = Math.max(maxUntil, actor.quarantineUntil);
      }
      maxRisk = Math.max(maxRisk, actor.riskScore);
    }

    if (actorKey) {
      const keyHash = hashId(actorKey);
      const keyProf = this.state.actorProfiles[keyHash];
      if (keyProf) {
        this.decayProfile(keyProf, now);
        if (keyProf.quarantineUntil > now) {
          maxUntil = Math.max(maxUntil, keyProf.quarantineUntil);
        }
        maxRisk = Math.max(maxRisk, keyProf.riskScore);
      }
    }

    const rateLimitMultiplier = this.getRateLimitMultiplier(rawIp, now);
    if (maxUntil > now) {
      return {
        quarantined: true,
        retryAfterSec: Math.max(1, Math.ceil((maxUntil - now) / 1000)),
        riskScore: maxRisk,
        rateLimitMultiplier,
      };
    }

    return {
      quarantined: false,
      retryAfterSec: 0,
      riskScore: maxRisk,
      rateLimitMultiplier,
    };
  }

  private promoteLearnedSignature(params: {
    kind: LearnedSignatureKind;
    value: string;
    category: CyberAttackCategory;
    weight: number;
    autoBlock: boolean;
    now: number;
  }): boolean {
    const normalized = sanitizeEvidenceToken(params.value);
    if (!normalized || normalized.length < 3) return false;
    if (params.kind === 'user_agent' && COMMON_BROWSER_UA_TOKENS.has(normalized)) {
      return false;
    }

    const existing = this.state.learnedSignatures.find(
      (r) => r.kind === params.kind && r.value === normalized
    );
    if (existing) {
      existing.hits += 1;
      existing.lastMatchedAt = params.now;
      existing.expiresAt = params.now + RULE_TTL_MS;
      existing.weight = Math.max(existing.weight, params.weight);
      existing.autoBlock = existing.autoBlock || params.autoBlock;
      return false;
    }

    if (this.state.learnedSignatures.length >= MAX_LEARNED_RULES) {
      this.state.learnedSignatures.sort((a, b) => a.lastMatchedAt - b.lastMatchedAt);
      this.state.learnedSignatures.shift();
    }

    const id = crypto
      .createHash('sha256')
      .update(`${params.kind}:${normalized}`)
      .digest('hex')
      .slice(0, 12);

    const newRule: LearnedSignatureRule = {
      id,
      kind: params.kind,
      value: normalized,
      displayValue: maskRulePattern(params.kind, normalized),
      category: params.category,
      weight: params.weight,
      hits: 1,
      autoBlock: params.autoBlock,
      createdAt: params.now,
      lastMatchedAt: params.now,
      expiresAt: params.now + RULE_TTL_MS,
    };

    this.state.learnedSignatures.push(newRule);
    this.state.policyVersion += 1;
    this.state.lastEvolvedAt = params.now;

    securityLog('cyber_rule_learned', {
      detail: `${params.category}:${newRule.displayValue}`,
      extra: {
        ruleId: newRule.id,
        kind: params.kind,
        autoBlock: newRule.autoBlock,
        policyVersion: this.state.policyVersion,
      },
    });
    return true;
  }

  private observeAndMaybeLearn(params: {
    kind: LearnedSignatureKind;
    rawValue: string;
    category: CyberAttackCategory;
    actorHash: string;
    severity: number;
    now: number;
  }): boolean {
    const normalized = sanitizeEvidenceToken(params.rawValue);
    if (!normalized || normalized.length < 3) return false;
    if (params.kind === 'user_agent' && COMMON_BROWSER_UA_TOKENS.has(normalized)) {
      return false;
    }

    const existingRule = this.state.learnedSignatures.find(
      (r) => r.kind === params.kind && r.value === normalized
    );
    if (existingRule) {
      existingRule.hits += 1;
      existingRule.lastMatchedAt = params.now;
      existingRule.expiresAt = params.now + RULE_TTL_MS;
      return false;
    }

    // Immediate promotion for high-severity exploit signatures
    if (params.severity >= 30) {
      return this.promoteLearnedSignature({
        kind: params.kind,
        value: normalized,
        category: params.category,
        weight: Math.min(45, params.severity),
        autoBlock: true,
        now: params.now,
      });
    }

    const obsKey = `${params.kind}:${normalized}`;
    let obs = this.state.candidateObservations.find((c) => c.key === obsKey);
    if (!obs) {
      if (this.state.candidateObservations.length >= MAX_CANDIDATES) {
        this.state.candidateObservations.sort((a, b) => a.lastSeenAt - b.lastSeenAt);
        this.state.candidateObservations.shift();
      }
      obs = {
        key: obsKey,
        kind: params.kind,
        value: normalized,
        displayValue: maskRulePattern(params.kind, normalized),
        category: params.category,
        count: 0,
        actors: [],
        firstSeenAt: params.now,
        lastSeenAt: params.now,
      };
      this.state.candidateObservations.push(obs);
    }

    obs.count += 1;
    obs.lastSeenAt = params.now;
    if (!obs.actors.includes(params.actorHash) && obs.actors.length < 25) {
      obs.actors.push(params.actorHash);
    }

    // Auto-promote once seen >= 2 times across requests or actors
    if (obs.count >= 2) {
      this.state.candidateObservations = this.state.candidateObservations.filter(
        (c) => c.key !== obsKey
      );
      return this.promoteLearnedSignature({
        kind: params.kind,
        value: normalized,
        category: params.category,
        weight: Math.max(25, params.severity),
        autoBlock: true,
        now: params.now,
      });
    }

    return false;
  }

  public recordIncident(params: {
    ip: string;
    actorKey?: string;
    category: CyberAttackCategory;
    severity: number;
    blocked?: boolean;
    path?: string;
    userAgent?: string;
    evidenceToken?: string;
    payloadHash?: string;
    now?: number;
  }): {
    riskScore: number;
    quarantinedNow: boolean;
    retryAfterSec: number;
    learnedNewRule: boolean;
    posture: DefensePosture;
  } {
    const now = params.now ?? Date.now();
    const ipHash = hashId(params.ip || 'unknown');
    const subnetHash = hashId(extractSubnetPrefix(params.ip || 'unknown'));

    const actor = this.getOrCreateProfile(this.state.actorProfiles, ipHash, MAX_ACTOR_PROFILES, now);
    const subnet = this.getOrCreateProfile(
      this.state.subnetProfiles,
      subnetHash,
      MAX_SUBNET_PROFILES,
      now
    );

    actor.riskScore = Number((actor.riskScore + params.severity).toFixed(2));
    actor.strikes += 1;
    actor.lastIncidentAt = now;
    actor.categories[params.category] = (actor.categories[params.category] || 0) + 1;

    subnet.riskScore = Number((subnet.riskScore + params.severity * 0.6).toFixed(2));
    subnet.strikes += 1;
    subnet.lastIncidentAt = now;
    subnet.categories[params.category] = (subnet.categories[params.category] || 0) + 1;

    if (params.actorKey) {
      const aHash = hashId(params.actorKey);
      if (aHash !== ipHash) {
        const aProf = this.getOrCreateProfile(
          this.state.actorProfiles,
          aHash,
          MAX_ACTOR_PROFILES,
          now
        );
        aProf.riskScore = Number((aProf.riskScore + params.severity).toFixed(2));
        aProf.strikes += 1;
        aProf.lastIncidentAt = now;
      }
    }

    this.state.totalIncidentsLearned += 1;
    if (params.blocked) {
      this.state.totalThreatsBlocked += 1;
    }
    this.state.categoryCounts[params.category] =
      (this.state.categoryCounts[params.category] || 0) + 1;
    this.state.recentIncidentTimestamps.push(now);
    this.state.lastEvolvedAt = now;

    // Learn signatures from attack metadata
    let learnedNewRule = false;
    if (
      params.path &&
      (params.category === 'scanner_probe' || params.category === 'path_traversal_rce')
    ) {
      const pathToken = params.path.split('?')[0].slice(0, 100);
      if (pathToken && pathToken !== '/' && !pathToken.startsWith('/api/chat')) {
        if (
          this.observeAndMaybeLearn({
            kind: 'path',
            rawValue: pathToken,
            category: params.category,
            actorHash: ipHash,
            severity: params.severity,
            now,
          })
        ) {
          learnedNewRule = true;
        }
      }
    }

    if (params.evidenceToken) {
      if (
        this.observeAndMaybeLearn({
          kind: 'payload_token',
          rawValue: params.evidenceToken,
          category: params.category,
          actorHash: ipHash,
          severity: params.severity,
          now,
        })
      ) {
        learnedNewRule = true;
      }
    }

    if (params.payloadHash) {
      if (
        this.observeAndMaybeLearn({
          kind: 'ngram_hash',
          rawValue: params.payloadHash,
          category: params.category,
          actorHash: ipHash,
          severity: Math.max(15, params.severity),
          now,
        })
      ) {
        learnedNewRule = true;
      }
    }

    if (params.userAgent && params.severity >= 20) {
      const uaLower = params.userAgent.toLowerCase();
      const matchedUa = HOSTILE_UA_TOKENS.find((t) => uaLower.includes(t));
      if (matchedUa) {
        if (
          this.observeAndMaybeLearn({
            kind: 'user_agent',
            rawValue: matchedUa,
            category: params.category,
            actorHash: ipHash,
            severity: params.severity,
            now,
          })
        ) {
          learnedNewRule = true;
        }
      }
    }

    // Quarantine escalation check
    let quarantinedNow = false;
    let retryAfterSec = 0;
    const threshold = this.state.posture === 'lockdown' ? 25 : this.state.posture === 'elevated' ? 30 : 35;
    if (actor.riskScore >= threshold && actor.quarantineUntil <= now) {
      const tierIdx = Math.min(QUARANTINE_DURATIONS_SEC.length - 1, actor.quarantineCount);
      retryAfterSec = QUARANTINE_DURATIONS_SEC[tierIdx];
      actor.quarantineUntil = now + retryAfterSec * 1000;
      actor.quarantineCount += 1;
      quarantinedNow = true;
      securityLog('quarantine_applied', {
        ip: params.ip,
        detail: `${params.category}:${retryAfterSec}s`,
        extra: {
          riskScore: actor.riskScore,
          quarantineCount: actor.quarantineCount,
        },
      });
    } else if (actor.quarantineUntil > now) {
      retryAfterSec = Math.max(1, Math.ceil((actor.quarantineUntil - now) / 1000));
    }

    this.recomputePosture(now);
    this.schedulePersist();

    return {
      riskScore: actor.riskScore,
      quarantinedNow,
      retryAfterSec,
      learnedNewRule,
      posture: this.state.posture,
    };
  }

  private matchLearnedRules(params: {
    pathLower: string;
    uaLower: string;
    inspectableTextLower: string;
    payloadHash?: string;
    now: number;
  }): LearnedSignatureRule | null {
    for (const rule of this.state.learnedSignatures) {
      if (rule.expiresAt <= params.now) continue;
      if (rule.kind === 'path' && params.pathLower.includes(rule.value)) {
        return rule;
      }
      if (rule.kind === 'user_agent' && params.uaLower.includes(rule.value)) {
        return rule;
      }
      if (
        rule.kind === 'payload_token' &&
        params.inspectableTextLower &&
        params.inspectableTextLower.includes(rule.value)
      ) {
        return rule;
      }
      if (rule.kind === 'ngram_hash' && params.payloadHash && params.payloadHash === rule.value) {
        return rule;
      }
    }
    return null;
  }

  public inspectHttpRequest(
    req: Request,
    options: { now?: number } = {}
  ): HttpInspectionResult {
    const now = options.now ?? Date.now();
    const rawIp = extractClientIp(req);
    const qStatus = this.isQuarantined(rawIp, undefined, now);

    if (qStatus.quarantined) {
      this.state.totalThreatsBlocked += 1;
      this.schedulePersist();
      return {
        blocked: true,
        statusCode: 403,
        reason: `Akses ditangguhkan sementara oleh sistem perlindungan otomatis. Coba lagi dalam ${qStatus.retryAfterSec} detik.`,
        category: 'flood_anomaly',
        riskScore: qStatus.riskScore,
        posture: this.state.posture,
        rateLimitMultiplier: qStatus.rateLimitMultiplier,
        learnedNewRule: false,
        retryAfterSec: qStatus.retryAfterSec,
      };
    }

    const rawUrl = String(req.originalUrl || req.url || req.path || '/');
    const decodedUrl = safeDecode(rawUrl);
    const pathOnly = String(req.path || decodedUrl.split('?')[0] || '/');
    const pathLower = pathOnly.toLowerCase();
    const ua = String(req.headers['user-agent'] || '');
    const uaLower = ua.toLowerCase();

    // 1) Check learned rules first (auto-evolved defenses)
    const inspectableParts: string[] = [decodedUrl.toLowerCase()];
    if (req.query && typeof req.query === 'object') {
      try {
        inspectableParts.push(JSON.stringify(req.query).toLowerCase());
      } catch {}
    }
    const inspectableTextLower = inspectableParts.join(' ');

    const matchedRule = this.matchLearnedRules({
      pathLower,
      uaLower,
      inspectableTextLower,
      now,
    });

    if (matchedRule && matchedRule.autoBlock) {
      const res = this.recordIncident({
        ip: rawIp,
        category: matchedRule.category,
        severity: matchedRule.weight,
        blocked: true,
        path: pathOnly,
        userAgent: ua,
        now,
      });
      securityLog('cyber_attack_blocked', {
        ip: rawIp,
        detail: `learned_rule:${matchedRule.id}:${matchedRule.category}`,
      });
      return {
        blocked: true,
        statusCode: 403,
        reason: 'Permintaan diblokir oleh aturan perlindungan adaptif Maria AI.',
        category: matchedRule.category,
        riskScore: res.riskScore,
        posture: res.posture,
        rateLimitMultiplier: this.getRateLimitMultiplier(rawIp, now),
        learnedNewRule: res.learnedNewRule,
        retryAfterSec: res.retryAfterSec || undefined,
      };
    }

    // 2) Hostile automated vulnerability scanner User-Agent
    const hostileUa = HOSTILE_UA_TOKENS.find((t) => uaLower.includes(t));
    if (hostileUa) {
      const res = this.recordIncident({
        ip: rawIp,
        category: 'scanner_probe',
        severity: 35,
        blocked: true,
        path: pathOnly,
        userAgent: ua,
        evidenceToken: hostileUa,
        now,
      });
      securityLog('cyber_attack_blocked', {
        ip: rawIp,
        detail: `hostile_scanner_ua:${hostileUa}`,
      });
      return {
        blocked: true,
        statusCode: 403,
        reason: 'Aktivitas pemindaian otomatis tidak diizinkan.',
        category: 'scanner_probe',
        riskScore: res.riskScore,
        posture: res.posture,
        rateLimitMultiplier: this.getRateLimitMultiplier(rawIp, now),
        learnedNewRule: res.learnedNewRule,
        retryAfterSec: res.retryAfterSec || undefined,
      };
    }

    // 3) Recon / exploit path probes (/.env, /.git, /wp-login.php, etc.)
    if (SCANNER_PATH_RE.test(decodedUrl)) {
      const matchStr = decodedUrl.match(SCANNER_PATH_RE)?.[0] || pathOnly;
      const res = this.recordIncident({
        ip: rawIp,
        category: 'scanner_probe',
        severity: 35,
        blocked: true,
        path: pathOnly,
        userAgent: ua,
        evidenceToken: matchStr,
        now,
      });
      securityLog('cyber_attack_blocked', {
        ip: rawIp,
        detail: `scanner_path:${pathOnly.slice(0, 80)}`,
      });
      return {
        blocked: true,
        statusCode: 403,
        reason: 'Akses ke jalur yang dicurigai diblokir.',
        category: 'scanner_probe',
        riskScore: res.riskScore,
        posture: res.posture,
        rateLimitMultiplier: this.getRateLimitMultiplier(rawIp, now),
        learnedNewRule: res.learnedNewRule,
        retryAfterSec: res.retryAfterSec || undefined,
      };
    }

    // 4) URL / Query / Header exploit scan
    if (PATH_TRAVERSAL_RE.test(decodedUrl)) {
      const res = this.recordIncident({
        ip: rawIp,
        category: 'path_traversal_rce',
        severity: 40,
        blocked: true,
        path: pathOnly,
        userAgent: ua,
        evidenceToken: decodedUrl.match(PATH_TRAVERSAL_RE)?.[0] || '../',
        now,
      });
      securityLog('cyber_attack_blocked', {
        ip: rawIp,
        detail: 'url_path_traversal',
      });
      return {
        blocked: true,
        statusCode: 403,
        reason: 'Percobaan manipulasi jalur direktori diblokir.',
        category: 'path_traversal_rce',
        riskScore: res.riskScore,
        posture: res.posture,
        rateLimitMultiplier: this.getRateLimitMultiplier(rawIp, now),
        learnedNewRule: res.learnedNewRule,
        retryAfterSec: res.retryAfterSec || undefined,
      };
    }

    if (SQLI_PATTERNS.some((re) => re.test(decodedUrl))) {
      const matched = SQLI_PATTERNS.find((re) => re.test(decodedUrl));
      const res = this.recordIncident({
        ip: rawIp,
        category: 'sqli_nosqli',
        severity: 35,
        blocked: true,
        path: pathOnly,
        userAgent: ua,
        evidenceToken: decodedUrl.match(matched!)?.[0] || 'sqli_query',
        now,
      });
      securityLog('cyber_attack_blocked', {
        ip: rawIp,
        detail: 'url_sqli',
      });
      return {
        blocked: true,
        statusCode: 403,
        reason: 'Pola injeksi pada parameter permintaan diblokir.',
        category: 'sqli_nosqli',
        riskScore: res.riskScore,
        posture: res.posture,
        rateLimitMultiplier: this.getRateLimitMultiplier(rawIp, now),
        learnedNewRule: res.learnedNewRule,
        retryAfterSec: res.retryAfterSec || undefined,
      };
    }

    if (XSS_STRUCTURED_RE.test(decodedUrl) || COMMAND_RCE_RE.test(decodedUrl)) {
      const isRce = COMMAND_RCE_RE.test(decodedUrl);
      const cat: CyberAttackCategory = isRce ? 'path_traversal_rce' : 'xss_proto_pollution';
      const res = this.recordIncident({
        ip: rawIp,
        category: cat,
        severity: 35,
        blocked: true,
        path: pathOnly,
        userAgent: ua,
        evidenceToken: decodedUrl.match(isRce ? COMMAND_RCE_RE : XSS_STRUCTURED_RE)?.[0],
        now,
      });
      securityLog('cyber_attack_blocked', {
        ip: rawIp,
        detail: `url_${cat}`,
      });
      return {
        blocked: true,
        statusCode: 403,
        reason: 'Parameter berbahaya dalam permintaan diblokir.',
        category: cat,
        riskScore: res.riskScore,
        posture: res.posture,
        rateLimitMultiplier: this.getRateLimitMultiplier(rawIp, now),
        learnedNewRule: res.learnedNewRule,
        retryAfterSec: res.retryAfterSec || undefined,
      };
    }

    // 5) Structured query & JSON body scan (preserving conversational message text safety)
    if (req.query && typeof req.query === 'object') {
      const qHit = inspectObjectStructure(req.query, { skipConversationalText: false });
      if (qHit && qHit.category) {
        const res = this.recordIncident({
          ip: rawIp,
          category: qHit.category,
          severity: qHit.severity,
          blocked: true,
          path: pathOnly,
          userAgent: ua,
          evidenceToken: qHit.evidenceToken,
          now,
        });
        securityLog('cyber_attack_blocked', {
          ip: rawIp,
          detail: `query_${qHit.category}`,
        });
        return {
          blocked: true,
          statusCode: 403,
          reason: qHit.reason || 'Parameter kueri ditolak demi keamanan.',
          category: qHit.category,
          riskScore: res.riskScore,
          posture: res.posture,
          rateLimitMultiplier: this.getRateLimitMultiplier(rawIp, now),
          learnedNewRule: res.learnedNewRule,
          retryAfterSec: res.retryAfterSec || undefined,
        };
      }
    }

    const isChatEndpoint = pathLower.includes('/chat') || pathLower.includes('/live-turn');
    if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      const bHit = inspectObjectStructure(req.body, { skipConversationalText: isChatEndpoint });
      if (bHit && bHit.category) {
        const res = this.recordIncident({
          ip: rawIp,
          category: bHit.category,
          severity: bHit.severity,
          blocked: true,
          path: pathOnly,
          userAgent: ua,
          evidenceToken: bHit.evidenceToken,
          now,
        });
        securityLog('cyber_attack_blocked', {
          ip: rawIp,
          detail: `body_${bHit.category}`,
        });
        return {
          blocked: true,
          statusCode: 403,
          reason: bHit.reason || 'Muatan permintaan ditolak demi keamanan.',
          category: bHit.category,
          riskScore: res.riskScore,
          posture: res.posture,
          rateLimitMultiplier: this.getRateLimitMultiplier(rawIp, now),
          learnedNewRule: res.learnedNewRule,
          retryAfterSec: res.retryAfterSec || undefined,
        };
      }
    }

    return {
      blocked: false,
      statusCode: 200,
      riskScore: qStatus.riskScore,
      posture: this.state.posture,
      rateLimitMultiplier: qStatus.rateLimitMultiplier,
      learnedNewRule: false,
    };
  }

  public evaluateAdaptivePromptInjection(params: {
    ip: string;
    caller?: VerifiedCallerContext;
    text: string;
    now?: number;
  }): { blocked: boolean; flagged: boolean; matches: string[]; learnedNewRule: boolean } {
    const now = params.now ?? Date.now();
    const scan = scanInput(params.text);
    const trimmed = (params.text || '').trim();
    const payloadHash = trimmed
      ? crypto.createHash('sha256').update(trimmed.toLowerCase().slice(0, 400)).digest('hex').slice(0, 20)
      : undefined;

    // Also check if this exact payload hash was already auto-promoted
    const matchedHashRule = payloadHash
      ? this.state.learnedSignatures.find(
          (r) => r.kind === 'ngram_hash' && r.value === payloadHash && r.expiresAt > now
        )
      : undefined;

    if (!scan.flagged && !matchedHashRule) {
      return { blocked: false, flagged: false, matches: [], learnedNewRule: false };
    }

    const qStatus = this.isQuarantined(params.ip, params.caller?.actorKey, now);
    const shouldAutoBlock =
      shouldBlockOnInjection() ||
      Boolean(matchedHashRule?.autoBlock) ||
      qStatus.quarantined ||
      qStatus.riskScore >= 15 ||
      (this.state.posture === 'elevated' && scan.score >= 2) ||
      this.state.posture === 'lockdown';

    const inc = this.recordIncident({
      ip: params.ip,
      actorKey: params.caller?.actorKey,
      category: 'prompt_injection',
      severity: scan.score >= 2 ? 16 : 10,
      blocked: shouldAutoBlock,
      evidenceToken: scan.matches[0],
      payloadHash,
      now,
    });

    securityLog(shouldAutoBlock ? 'injection_blocked' : 'injection_flagged', {
      uid: params.caller?.uid || undefined,
      ip: params.ip,
      detail: scan.matches.join(',') || matchedHashRule?.id || 'learned_signature',
      extra: {
        riskScore: inc.riskScore,
        posture: inc.posture,
        autoBlocked: shouldAutoBlock,
      },
    });

    return {
      blocked: shouldAutoBlock,
      flagged: true,
      matches: scan.matches.length > 0 ? scan.matches : ['learned_injection_signature'],
      learnedNewRule: inc.learnedNewRule,
    };
  }

  public inspectWsMessage(params: {
    ip: string;
    actorKey?: string;
    rawText: string;
    payloadObj?: unknown;
    isConversational?: boolean;
    now?: number;
  }): { blocked: boolean; reason?: string; category?: CyberAttackCategory } {
    const now = params.now ?? Date.now();
    const q = this.isQuarantined(params.ip, params.actorKey, now);
    if (q.quarantined) {
      this.state.totalThreatsBlocked += 1;
      this.schedulePersist();
      return {
        blocked: true,
        reason: `Koneksi ditangguhkan sementara (${q.retryAfterSec} detik).`,
        category: 'flood_anomaly',
      };
    }

    if (params.payloadObj && typeof params.payloadObj === 'object') {
      const hit = inspectObjectStructure(params.payloadObj, {
        skipConversationalText: Boolean(params.isConversational),
      });
      if (hit && hit.category) {
        this.recordIncident({
          ip: params.ip,
          actorKey: params.actorKey,
          category: hit.category,
          severity: hit.severity,
          blocked: true,
          evidenceToken: hit.evidenceToken,
          now,
        });
        securityLog('cyber_attack_blocked', {
          ip: params.ip,
          detail: `ws_${hit.category}`,
        });
        return {
          blocked: true,
          reason: hit.reason || 'Muatan WebSocket tidak diizinkan.',
          category: hit.category,
        };
      }
    }

    // Track rapid identical flood frames on WebSocket
    const fp = crypto
      .createHash('sha256')
      .update(`${params.actorKey || hashId(params.ip)}:${params.rawText.slice(0, 120)}`)
      .digest('hex')
      .slice(0, 16);
    const repeatKey = `${hashId(params.ip)}:${fp}`;
    const prev = this.recentPayloadRepeats.get(repeatKey);
    if (prev && now - prev.lastSeenAt <= 4000) {
      prev.count += 1;
      prev.lastSeenAt = now;
      if (prev.count >= 25) {
        this.recordIncident({
          ip: params.ip,
          actorKey: params.actorKey,
          category: 'flood_anomaly',
          severity: 18,
          blocked: true,
          evidenceToken: `ws_flood:${fp}`,
          now,
        });
        return {
          blocked: true,
          reason: 'Aktivitas pengulangan pesan terlalu cepat terdeteksi.',
          category: 'flood_anomaly',
        };
      }
    } else {
      this.recentPayloadRepeats.set(repeatKey, { hash: fp, count: 1, lastSeenAt: now });
    }

    return { blocked: false };
  }

  public getStatusSnapshot(now = Date.now()): CyberDefenseStatusSnapshot {
    this.recomputePosture(now);
    const recentLearnedRules = [...this.state.learnedSignatures]
      .sort((a, b) => b.lastMatchedAt - a.lastMatchedAt)
      .slice(0, 12)
      .map((r) => ({
        id: r.id,
        kind: r.kind,
        pattern: r.displayValue,
        category: r.category,
        hits: r.hits,
        autoBlock: r.autoBlock,
        lastMatchedAt: r.lastMatchedAt,
      }));

    return {
      autoUpdateEnabled: true,
      posture: this.state.posture,
      rateLimitMultiplier: this.getRateLimitMultiplier(undefined, now),
      policyVersion: this.state.policyVersion,
      totalThreatsBlocked: this.state.totalThreatsBlocked,
      totalIncidentsLearned: this.state.totalIncidentsLearned,
      activeQuarantines: this.countActiveQuarantines(now),
      learnedRulesCount: this.state.learnedSignatures.length,
      lastEvolvedAt: this.state.lastEvolvedAt || null,
      categoryCounts: { ...this.state.categoryCounts },
      recentLearnedRules,
    };
  }
}

export const cyberDefense = new AdaptiveCyberDefenseEngine();
