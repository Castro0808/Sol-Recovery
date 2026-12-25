import { Keypair, PublicKey } from '@solana/web3.js';
import {
  generateMnemonic,
  mnemonicToSeedSync,
  validateMnemonic,
} from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha512 } from '@noble/hashes/sha2.js';
import bs58 from 'bs58';

const textEncoder = new TextEncoder();
const ED25519_SEED_KEY = textEncoder.encode('ed25519 seed');
const HARDENED_OFFSET = 0x80000000;
const WORDLIST_SET = new Set<string>(wordlist);

export type DerivationPresetId =
  | 'phantom-solflare'
  | 'ledger-sollet'
  | 'legacy-root'
  | 'bip44-change'
  | 'custom';

export interface DerivationPreset {
  id: DerivationPresetId;
  label: string;
  wallets: string;
  template: string;
  example: string;
  supportsIndex: boolean;
  notes: string;
}

export const DERIVATION_PRESETS: DerivationPreset[] = [
  {
    id: 'phantom-solflare',
    label: 'Phantom / Solflare Standard',
    wallets: 'Phantom, Solflare, Backpack, Glow, Exodus',
    template: "m/44'/501'/{i}'/0'",
    example: "m/44'/501'/0'/0'",
    supportsIndex: true,
    notes: 'Default BIP44 hardened derivation path used by modern Solana wallets.',
  },
  {
    id: 'ledger-sollet',
    label: 'Ledger / Sollet Account',
    wallets: 'Sollet, older Ledger Live, Slope',
    template: "m/44'/501'/{i}'",
    example: "m/44'/501'/0'",
    supportsIndex: true,
    notes: 'Common when migrating older wallets or Ledger hardware accounts.',
  },
  {
    id: 'bip44-change',
    label: 'Extended Change Index',
    wallets: 'Custom CLI / Trust Wallet variants',
    template: "m/44'/501'/0'/{i}'",
    example: "m/44'/501'/0'/0'",
    supportsIndex: true,
    notes: 'Increments the fourth path level instead of the account index.',
  },
  {
    id: 'legacy-root',
    label: 'Legacy Root Path',
    wallets: 'Early Solana CLI / single-key tools',
    template: "m/44'/501'",
    example: "m/44'/501'",
    supportsIndex: false,
    notes: 'Fixed two-level root derivation path producing a single account.',
  },
];

export interface DerivedAccount {
  index: number;
  path: string;
  publicKey: string;
  secretKeyBase58: string;
  secretKeyHex: string;
  secretKeyJson: string;
  seedHex: string;
}

export type PrivateKeyFormat = 'base58-64' | 'base58-32' | 'hex-64' | 'hex-32' | 'json-64' | 'json-32';

export interface MnemonicValidation {
  normalized: string;
  words: string[];
  wordCount: number;
  isValidLength: boolean;
  invalidWords: { index: number; word: string }[];
  isValidChecksum: boolean;
  isValid: boolean;
  error: string | null;
}

export interface RecoveredPrivateKeyResult {
  account: DerivedAccount;
  format: PrivateKeyFormat;
  formatLabel: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().replace(/^0x/i, '');
  if (clean.length === 0 || clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) {
    throw new Error('Invalid hexadecimal characters.');
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function formatSecretKeyJson(bytes: Uint8Array): string {
  return `[${Array.from(bytes).join(',')}]`;
}

export function normalizeMnemonic(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ');
}

export function generateTestMnemonic(wordCount: 12 | 24 = 12): string {
  const strength = wordCount === 24 ? 256 : 128;
  return generateMnemonic(wordlist, strength);
}

export function getBip39Suggestions(prefix: string, limit = 5): string[] {
  const clean = prefix.trim().toLowerCase();
  if (!clean) return [];
  const matches: string[] = [];
  for (const word of wordlist) {
    if (word.startsWith(clean)) {
      matches.push(word);
      if (matches.length >= limit) break;
    }
  }
  return matches;
}

export function validateMnemonicPhrase(input: string): MnemonicValidation {
  const normalized = normalizeMnemonic(input);
  if (!normalized) {
    return {
      normalized: '',
      words: [],
      wordCount: 0,
      isValidLength: false,
      invalidWords: [],
      isValidChecksum: false,
      isValid: false,
      error: null,
    };
  }

  const words = normalized.split(' ');
  const wordCount = words.length;
  const isValidLength = [12, 15, 18, 21, 24].includes(wordCount);

  const invalidWords: { index: number; word: string }[] = [];
  words.forEach((word, index) => {
    if (!WORDLIST_SET.has(word)) {
      invalidWords.push({ index: index + 1, word });
    }
  });

  if (invalidWords.length > 0) {
    const preview = invalidWords
      .slice(0, 4)
      .map((item) => `#${item.index} "${item.word}"`)
      .join(', ');
    return {
      normalized,
      words,
      wordCount,
      isValidLength,
      invalidWords,
      isValidChecksum: false,
      isValid: false,
      error: `Word${invalidWords.length > 1 ? 's' : ''} not in the BIP39 English wordlist: ${preview}${
        invalidWords.length > 4 ? ` (+${invalidWords.length - 4} more)` : ''
      }.`,
    };
  }

  if (!isValidLength) {
    return {
      normalized,
      words,
      wordCount,
      isValidLength: false,
      invalidWords: [],
      isValidChecksum: false,
      isValid: false,
      error: `Expected 12, 15, 18, 21, or 24 words (currently ${wordCount}).`,
    };
  }

  const isValidChecksum = validateMnemonic(normalized, wordlist);
  if (!isValidChecksum) {
    return {
      normalized,
      words,
      wordCount,
      isValidLength: true,
      invalidWords: [],
      isValidChecksum: false,
      isValid: false,
      error: 'Invalid BIP39 checksum. Double-check word order or verify a similar-looking word.',
    };
  }

  return {
    normalized,
    words,
    wordCount,
    isValidLength: true,
    invalidWords: [],
    isValidChecksum: true,
    isValid: true,
    error: null,
  };
}

/**
 * SLIP-0010 Ed25519 hardened key derivation.
 * Produces byte-for-byte identical output to `ed25519-hd-key` derivePath.
 */
export function deriveSlip10Ed25519(path: string, seed: Uint8Array): Uint8Array {
  const cleaned = path.trim();
  if (!/^m(\/\d+')+$/.test(cleaned)) {
    throw new Error(
      `Invalid SLIP-0010 path "${cleaned}". Use hardened segments like m/44'/501'/0'/0'.`
    );
  }

  let digest = hmac(sha512, ED25519_SEED_KEY, seed);
  let key = digest.slice(0, 32);
  let chainCode = digest.slice(32);

  const segments = cleaned.slice(2).split('/');
  for (const segment of segments) {
    const rawIndex = Number(segment.slice(0, -1));
    if (!Number.isInteger(rawIndex) || rawIndex < 0 || rawIndex >= HARDENED_OFFSET) {
      throw new Error(`Invalid derivation index in segment "${segment}".`);
    }
    const index = (rawIndex + HARDENED_OFFSET) >>> 0;
    const data = new Uint8Array(1 + 32 + 4);
    data[0] = 0;
    data.set(key, 1);
    new DataView(data.buffer).setUint32(33, index, false);

    digest = hmac(sha512, chainCode, data);
    key = digest.slice(0, 32);
    chainCode = digest.slice(32);
  }

  return key;
}

export function isValidPathTemplate(template: string): {
  valid: boolean;
  supportsIndex: boolean;
  error: string | null;
} {
  const clean = template.trim();
  if (!clean) {
    return { valid: false, supportsIndex: false, error: 'Enter a derivation path.' };
  }
  const supportsIndex = clean.includes('{i}');
  const testPath = clean.replace(/\{i\}/g, '0');
  if (!/^m(\/\d+')+$/.test(testPath)) {
    return {
      valid: false,
      supportsIndex,
      error: "Path must start with m/ and use hardened segments ending in ' (e.g. m/44'/501'/{i}'/0').",
    };
  }
  return { valid: true, supportsIndex, error: null };
}

export function buildPathFromTemplate(template: string, index: number): string {
  return template.trim().replace(/\{i\}/g, String(index));
}

function keypairToAccount(keypair: Keypair, index: number, path: string): DerivedAccount {
  const secretKey = keypair.secretKey;
  const seed = secretKey.slice(0, 32);
  return {
    index,
    path,
    publicKey: keypair.publicKey.toBase58(),
    secretKeyBase58: bs58.encode(secretKey),
    secretKeyHex: bytesToHex(secretKey),
    secretKeyJson: formatSecretKeyJson(secretKey),
    seedHex: bytesToHex(seed),
  };
}

export async function deriveAccountsFromMnemonic(
  mnemonicInput: string,
  passphrase: string,
  pathTemplate: string,
  count: number
): Promise<DerivedAccount[]> {
  const validation = validateMnemonicPhrase(mnemonicInput);
  if (!validation.isValid) {
    throw new Error(validation.error ?? 'Invalid BIP39 mnemonic phrase.');
  }

  const templateCheck = isValidPathTemplate(pathTemplate);
  if (!templateCheck.valid) {
    throw new Error(templateCheck.error ?? 'Invalid derivation path.');
  }

  const seed = mnemonicToSeedSync(validation.normalized, passphrase);
  const safeCount = templateCheck.supportsIndex ? Math.max(1, Math.min(20, count)) : 1;

  const accounts: DerivedAccount[] = [];
  for (let i = 0; i < safeCount; i++) {
    const path = buildPathFromTemplate(pathTemplate, i);
    const derivedSeed = deriveSlip10Ed25519(path, seed);
    const keypair = await Keypair.fromSeed(derivedSeed);
    accounts.push(keypairToAccount(keypair, i, path));
  }

  return accounts;
}

export async function recoverFromPrivateKey(rawInput: string): Promise<RecoveredPrivateKeyResult> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Paste a Base58 private key, Hex secret key, or Solana CLI JSON byte array.');
  }

  // 1. JSON byte array (Solana CLI id.json format)
  if (trimmed.startsWith('[')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error('Could not parse JSON byte array. Expected format: [12, 34, 56, ...].');
    }
    if (
      !Array.isArray(parsed) ||
      !parsed.every((n) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 255)
    ) {
      throw new Error('JSON array must contain only integer byte values from 0 to 255.');
    }
    const bytes = new Uint8Array(parsed);
    if (bytes.length === 64) {
      const kp = await Keypair.fromSecretKey(bytes);
      return {
        account: keypairToAccount(kp, 0, 'Direct Key (JSON 64B)'),
        format: 'json-64',
        formatLabel: 'Solana CLI JSON Array (64 bytes)',
      };
    }
    if (bytes.length === 32) {
      const kp = await Keypair.fromSeed(bytes);
      return {
        account: keypairToAccount(kp, 0, 'Direct Seed (JSON 32B)'),
        format: 'json-32',
        formatLabel: 'JSON Raw Seed Array (32 bytes)',
      };
    }
    throw new Error(`Expected 64 bytes (or 32-byte seed) in JSON array, received ${bytes.length}.`);
  }

  // 2. Hexadecimal (64-byte secret key = 128 chars, 32-byte seed = 64 chars)
  const strippedHex = trimmed.replace(/^0x/i, '').replace(/\s+/g, '');
  if (/^[0-9a-fA-F]+$/.test(strippedHex) && (strippedHex.length === 128 || strippedHex.length === 64)) {
    const bytes = hexToBytes(strippedHex);
    if (bytes.length === 64) {
      const kp = await Keypair.fromSecretKey(bytes);
      return {
        account: keypairToAccount(kp, 0, 'Direct Key (Hex 64B)'),
        format: 'hex-64',
        formatLabel: 'Hexadecimal Secret Key (64 bytes)',
      };
    }
    const kp = await Keypair.fromSeed(bytes);
    return {
      account: keypairToAccount(kp, 0, 'Direct Seed (Hex 32B)'),
      format: 'hex-32',
      formatLabel: 'Hexadecimal Seed (32 bytes)',
    };
  }

  // 3. Base58 (Phantom / Solflare export format)
  let decoded: Uint8Array;
  try {
    decoded = bs58.decode(trimmed);
  } catch {
    throw new Error(
      'Invalid key format. Provide a Base58 private key (Phantom/Solflare), 64/128-char Hex string, or 64-byte JSON array.'
    );
  }

  if (decoded.length === 64) {
    const kp = await Keypair.fromSecretKey(decoded);
    return {
      account: keypairToAccount(kp, 0, 'Direct Key (Base58 64B)'),
      format: 'base58-64',
      formatLabel: 'Base58 Private Key (64 bytes — Phantom / Solflare)',
    };
  }
  if (decoded.length === 32) {
    const kp = await Keypair.fromSeed(decoded);
    return {
      account: keypairToAccount(kp, 0, 'Direct Seed (Base58 32B)'),
      format: 'base58-32',
      formatLabel: 'Base58 Raw Seed (32 bytes)',
    };
  }

  throw new Error(
    `Decoded Base58 length is ${decoded.length} bytes. Solana secret keys must be 64 bytes (or 32-byte seed).`
  );
}

export function validateSolanaAddress(address: string): { valid: boolean; error: string | null } {
  const clean = address.trim();
  if (!clean) return { valid: false, error: null };
  try {
    const pk = new PublicKey(clean);
    if (pk.toBytes().length !== 32) {
      return { valid: false, error: 'Decoded key is not 32 bytes.' };
    }
    return { valid: true, error: null };
  } catch {
    return { valid: false, error: 'Not a valid Base58 Solana public key.' };
  }
}

export function truncateMiddle(value: string, start = 6, end = 6): string {
  if (value.length <= start + end + 3) return value;
  return `${value.slice(0, start)}…${value.slice(-end)}`;
}
