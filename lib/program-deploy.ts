export type DeployTool = 'solana-cli' | 'anchor';
export type DeployAction = 'deploy' | 'upgrade' | 'set-authority' | 'close-buffer';
export type DeployCluster = 'devnet' | 'mainnet-beta' | 'testnet' | 'localnet' | 'custom';
export type OutputFormat = 'shell' | 'anchor-toml' | 'preflight-mjs';

export interface DeployConfig {
  tool: DeployTool;
  action: DeployAction;
  cluster: DeployCluster;
  customRpcUrl: string;
  programName: string;
  binaryPath: string;
  programKeypairPath: string;
  programId: string;
  walletPath: string;
  newAuthority: string;
  makeImmutable: boolean;
  bufferAddress: string;
  priorityFeeMicroLamports: number;
  maxSignAttempts: number;
  useFinalizedCommitment: boolean;
  includeIdlCommand: boolean;
  idlPath: string;
  binarySizeBytes: number;
}

export interface ProgramRentEstimate {
  binaryBytes: number;
  programAccountBytes: number;
  programDataBytes: number;
  programAccountRentLamports: number;
  programDataRentLamports: number;
  bufferRentLamports: number;
  totalDeployLamports: number;
  upgradePeakLamports: number;
  estimatedTxFeesLamports: number;
  recommendedFundingSol: number;
  approxSignatures: number;
}

// Solana BPF Upgradeable Loader constants & standard rent formula:
// lamports = (128 + data_len) * 3480 lamports/byte-year * 2 years
const ACCOUNT_STORAGE_OVERHEAD = 128;
const LAMPORTS_PER_BYTE_YEAR = 3480;
const EXEMPTION_THRESHOLD = 2;
const LAMPORTS_PER_BYTE_EXEMPT = LAMPORTS_PER_BYTE_YEAR * EXEMPTION_THRESHOLD; // 6960
const PROGRAM_ACCOUNT_SIZE = 36;
const PROGRAM_DATA_METADATA_SIZE = 45;
const MAX_BPF_DATA_PER_TX = 980; // conservative chunk size per Write instruction
const BASE_FEE_LAMPORTS = 5000;

export function calculateRentExemptLamports(dataLengthBytes: number): number {
  const safeBytes = Math.max(0, Math.floor(dataLengthBytes));
  return (ACCOUNT_STORAGE_OVERHEAD + safeBytes) * LAMPORTS_PER_BYTE_EXEMPT;
}

export function estimateProgramDeployCost(
  binarySizeBytes: number,
  priorityFeeMicroLamports = 0
): ProgramRentEstimate {
  const safeBinary = Math.max(0, Math.floor(binarySizeBytes));
  const programDataBytes = PROGRAM_DATA_METADATA_SIZE + safeBinary;
  const programAccountRentLamports = calculateRentExemptLamports(PROGRAM_ACCOUNT_SIZE);
  const programDataRentLamports = calculateRentExemptLamports(programDataBytes);
  const bufferRentLamports = calculateRentExemptLamports(safeBinary + 37);

  // Deploy writes the ELF into a temporary buffer, then deploys Program + ProgramData.
  // Typically ~1 chunk tx per ~980 bytes plus initialize/deploy/finalize txs.
  const approxSignatures = Math.max(3, Math.ceil(safeBinary / MAX_BPF_DATA_PER_TX) + 3);
  const priorityPerTxLamports = Math.ceil((Math.max(0, priorityFeeMicroLamports) * 200_000) / 1_000_000);
  const estimatedTxFeesLamports = approxSignatures * (BASE_FEE_LAMPORTS + priorityPerTxLamports);

  const totalDeployLamports = programAccountRentLamports + programDataRentLamports;
  const upgradePeakLamports = bufferRentLamports + estimatedTxFeesLamports;

  // Recommend ~1.05x buffer rent + fees + tiny cushion for CLI retries
  const rawRecommended =
    Math.max(totalDeployLamports, bufferRentLamports) + estimatedTxFeesLamports + 500_000;
  const recommendedFundingSol = rawRecommended / 1e9;

  return {
    binaryBytes: safeBinary,
    programAccountBytes: PROGRAM_ACCOUNT_SIZE,
    programDataBytes,
    programAccountRentLamports,
    programDataRentLamports,
    bufferRentLamports,
    totalDeployLamports,
    upgradePeakLamports,
    estimatedTxFeesLamports,
    recommendedFundingSol,
    approxSignatures,
  };
}

export function lamportsToSol(lamports: number, decimals = 6): string {
  return (lamports / 1e9).toFixed(decimals);
}

export function sanitizeProgramName(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'my_program';
}

export function getClusterRpcUrl(cluster: DeployCluster, customRpcUrl: string): string {
  switch (cluster) {
    case 'mainnet-beta':
      return 'https://api.mainnet-beta.solana.com';
    case 'devnet':
      return 'https://api.devnet.solana.com';
    case 'testnet':
      return 'https://api.testnet.solana.com';
    case 'localnet':
      return 'http://127.0.0.1:8899';
    case 'custom':
      return customRpcUrl.trim() || 'https://api.mainnet-beta.solana.com';
  }
}

export function getClusterFlagValue(cluster: DeployCluster, customRpcUrl: string): string {
  if (cluster === 'mainnet-beta') return 'mainnet-beta';
  if (cluster === 'devnet') return 'devnet';
  if (cluster === 'testnet') return 'testnet';
  if (cluster === 'localnet') return 'http://127.0.0.1:8899';
  return customRpcUrl.trim() || 'https://api.mainnet-beta.solana.com';
}

export function getOutputFilename(config: DeployConfig, format: OutputFormat): string {
  const name = sanitizeProgramName(config.programName);
  if (format === 'anchor-toml') return 'Anchor.toml';
  if (format === 'preflight-mjs') return `preflight-${name}.mjs`;
  return `${config.action}-${name}.sh`;
}

function buildShellScript(config: DeployConfig): string {
  const progName = sanitizeProgramName(config.programName);
  const rpcFlag = getClusterFlagValue(config.cluster, config.customRpcUrl);
  const wallet = config.walletPath.trim() || '~/.config/solana/id.json';
  const binary = config.binaryPath.trim() || `target/deploy/${progName}.so`;
  const progKeypair = config.programKeypairPath.trim() || `target/deploy/${progName}-keypair.json`;
  const programId = config.programId.trim() || '<PROGRAM_ID>';
  const idlFile = config.idlPath.trim() || `target/idl/${progName}.json`;
  const newAuth = config.newAuthority.trim() || '<NEW_AUTHORITY_PUBKEY>';
  const buffer = config.bufferAddress.trim() || '<BUFFER_PUBKEY>';
  const estimate = estimateProgramDeployCost(config.binarySizeBytes, config.priorityFeeMicroLamports);

  const priorityFlag =
    config.priorityFeeMicroLamports > 0
      ? ` \\\n  --with-compute-unit-price ${Math.floor(config.priorityFeeMicroLamports)}`
      : '';
  const signAttemptsFlag =
    config.maxSignAttempts > 0 && config.maxSignAttempts !== 100
      ? ` \\\n  --max-sign-attempts ${Math.floor(config.maxSignAttempts)}`
      : '';
  const commitmentFlag = config.useFinalizedCommitment ? ` \\\n  --commitment finalized` : '';

  const header = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    '',
    `# Solana Program ${config.action} — ${progName}`,
    `# Cluster: ${rpcFlag}`,
    `# Est. rent reserve: ~${lamportsToSol(estimate.totalDeployLamports, 4)} SOL (recommended wallet: >= ${estimate.recommendedFundingSol.toFixed(4)} SOL)`,
    '',
  ];

  if (config.action === 'close-buffer') {
    return [
      ...header,
      '# 1. List open program buffers owned by your authority',
      `solana program show --buffers --url ${rpcFlag} --keypair ${wallet}`,
      '',
      '# 2. Close a specific buffer to reclaim its rent SOL',
      `solana program close ${buffer} \\`,
      `  --url ${rpcFlag} \\`,
      `  --keypair ${wallet} \\`,
      `  --recipient $(solana address -k ${wallet})`,
      '',
      '# Optional: close ALL abandoned buffers at once',
      `# solana program close --buffers --url ${rpcFlag} --keypair ${wallet}`,
    ].join('\n');
  }

  if (config.action === 'set-authority') {
    const authFlags = config.makeImmutable
      ? '  --final'
      : `  --new-upgrade-authority ${newAuth}`;
    return [
      ...header,
      '# Verify current program metadata and upgrade authority first',
      `solana program show ${programId} --url ${rpcFlag}`,
      '',
      config.makeImmutable
        ? '# WARNING: Making a program immutable (--final) cannot be undone.'
        : `# Transfer upgrade authority to ${newAuth}`,
      `solana program set-upgrade-authority ${programId} \\`,
      `  --url ${rpcFlag} \\`,
      `  --keypair ${wallet} \\`,
      authFlags,
      '',
      '# Re-check updated authority',
      `solana program show ${programId} --url ${rpcFlag}`,
    ].join('\n');
  }

  if (config.action === 'upgrade') {
    if (config.tool === 'anchor') {
      const anchorCluster =
        config.cluster === 'custom'
          ? getClusterRpcUrl(config.cluster, config.customRpcUrl)
          : config.cluster;
      return [
        ...header,
        '# 1. Build the program artifact',
        'anchor build',
        '',
        '# 2. Check payer balance before upgrading',
        `solana balance --url ${rpcFlag} --keypair ${wallet}`,
        '',
        '# 3. Upgrade existing deployed program',
        `anchor upgrade ${binary} \\`,
        `  --program-id ${programId} \\`,
        `  --provider.cluster ${anchorCluster} \\`,
        `  --provider.wallet ${wallet}`,
        ...(config.includeIdlCommand
          ? [
              '',
              '# 4. Publish updated Anchor IDL on-chain',
              `anchor idl upgrade ${programId} \\`,
              `  --filepath ${idlFile} \\`,
              `  --provider.cluster ${anchorCluster} \\`,
              `  --provider.wallet ${wallet}`,
            ]
          : []),
        '',
        '# Verify deployed slot and authority',
        `solana program show ${programId} --url ${rpcFlag}`,
      ].join('\n');
    }

    return [
      ...header,
      '# 1. Check payer balance and current program authority',
      `solana balance --url ${rpcFlag} --keypair ${wallet}`,
      `solana program show ${programId} --url ${rpcFlag}`,
      '',
      '# 2. Deploy new binary to existing Program ID',
      `solana program deploy ${binary} \\`,
      `  --program-id ${programId} \\`,
      `  --upgrade-authority ${wallet} \\`,
      `  --keypair ${wallet} \\`,
      `  --url ${rpcFlag}${priorityFlag}${signAttemptsFlag}${commitmentFlag}`,
      '',
      '# 3. Confirm updated slot',
      `solana program show ${programId} --url ${rpcFlag}`,
    ].join('\n');
  }

  // Deploy new program
  if (config.tool === 'anchor') {
    const anchorCluster =
      config.cluster === 'custom'
        ? getClusterRpcUrl(config.cluster, config.customRpcUrl)
        : config.cluster;
    return [
      ...header,
      '# 1. Build SBF binary and generate program keypair if missing',
      'anchor build',
      'anchor keys sync',
      '',
      '# 2. Confirm wallet balance covers rent-exempt reserve + tx fees',
      `solana balance --url ${rpcFlag} --keypair ${wallet}`,
      '',
      '# 3. Deploy program via Anchor',
      `anchor deploy \\`,
      `  --program-name ${progName} \\`,
      `  --provider.cluster ${anchorCluster} \\`,
      `  --provider.wallet ${wallet}`,
      ...(config.includeIdlCommand
        ? [
            '',
            '# 4. Initialize Anchor IDL on-chain',
            `anchor idl init ${programId} \\`,
            `  --filepath ${idlFile} \\`,
            `  --provider.cluster ${anchorCluster} \\`,
            `  --provider.wallet ${wallet}`,
          ]
        : []),
      '',
      '# Verify deployment on-chain',
      `solana program show ${programId} --url ${rpcFlag}`,
    ].join('\n');
  }

  return [
    ...header,
    '# 1. Ensure you have a program keypair (skip if already generated)',
    `if [ ! -f "${progKeypair}" ]; then`,
    `  solana-keygen new --no-bip39-passphrase -o "${progKeypair}"`,
    'fi',
    `PROGRAM_ID=$(solana address -k "${progKeypair}")`,
    'echo "Program ID: $PROGRAM_ID"',
    '',
    '# 2. Verify payer balance before broadcasting',
    `solana balance --url ${rpcFlag} --keypair ${wallet}`,
    '',
    '# 3. Deploy compiled .so binary',
    `solana program deploy ${binary} \\`,
    `  --program-id "${progKeypair}" \\`,
    `  --keypair ${wallet} \\`,
    `  --url ${rpcFlag}${priorityFlag}${signAttemptsFlag}${commitmentFlag}`,
    '',
    '# 4. Verify program metadata & authority',
    `solana program show "$PROGRAM_ID" --url ${rpcFlag}`,
  ].join('\n');
}

function buildAnchorToml(config: DeployConfig): string {
  const progName = sanitizeProgramName(config.programName);
  const programId = config.programId.trim() || 'REPLACE_WITH_PROGRAM_ID';
  const wallet = config.walletPath.trim() || '~/.config/solana/id.json';
  const clusterKey = config.cluster === 'custom' ? 'mainnet' : config.cluster === 'mainnet-beta' ? 'mainnet' : config.cluster;
  const providerCluster =
    config.cluster === 'custom'
      ? getClusterRpcUrl(config.cluster, config.customRpcUrl)
      : config.cluster;

  return `[toolchain]
anchor_version = "0.30.1"

[features]
resolution = true
skip-lint = false

[programs.${clusterKey}]
${progName} = "${programId}"

[registry]
url = "https://api.apr.dev"

[provider]
cluster = "${providerCluster}"
wallet = "${wallet}"

[scripts]
test = "yarn run ts-mocha -p ./tsconfig.json -t 1000000 tests/**/*.ts"
`;
}

function buildPreflightNodeScript(config: DeployConfig): string {
  const progName = sanitizeProgramName(config.programName);
  const rpcUrl = getClusterRpcUrl(config.cluster, config.customRpcUrl);
  const binary = config.binaryPath.trim() || `target/deploy/${progName}.so`;
  const wallet = config.walletPath.trim() || '~/.config/solana/id.json';

  return `import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { Connection, Keypair } from "@solana/web3.js";

const RPC_URL = process.env.SOLANA_RPC_URL || ${JSON.stringify(rpcUrl)};
const BINARY_PATH = ${JSON.stringify(binary)};
const WALLET_PATH = ${JSON.stringify(wallet)}.replace(/^~(?=$|\\/|\\\\)/, os.homedir());

async function main() {
  const resolvedBinary = path.resolve(BINARY_PATH);
  if (!fs.existsSync(resolvedBinary)) {
    throw new Error(\`Compiled binary not found: \${resolvedBinary}\`);
  }

  const elf = fs.readFileSync(resolvedBinary);
  const sha256 = crypto.createHash("sha256").update(elf).digest("hex");

  const secretArray = JSON.parse(fs.readFileSync(WALLET_PATH, "utf8"));
  const payer = Keypair.fromSecretKey(Uint8Array.from(secretArray));
  const connection = new Connection(RPC_URL, "confirmed");

  const [balanceLamports, progRent, dataRent, bufferRent] = await Promise.all([
    connection.getBalance(payer.publicKey),
    connection.getMinimumBalanceForRentExemption(36),
    connection.getMinimumBalanceForRentExemption(45 + elf.length),
    connection.getMinimumBalanceForRentExemption(37 + elf.length),
  ]);

  const totalDeployRent = progRent + dataRent;
  const requiredPeak = Math.max(totalDeployRent, bufferRent) + 500_000;

  console.log("Program Binary:", resolvedBinary);
  console.log("Size:", elf.length, "bytes", \`(\${(elf.length / 1024).toFixed(1)} KB)\`);
  console.log("SHA-256:", sha256);
  console.log("Payer Wallet:", payer.publicKey.toBase58());
  console.log("Current Balance:", (balanceLamports / 1e9).toFixed(6), "SOL");
  console.log("Program Rent Reserve:", (totalDeployRent / 1e9).toFixed(6), "SOL");
  console.log("Temp Buffer Rent:", (bufferRent / 1e9).toFixed(6), "SOL");
  console.log("Status:", balanceLamports >= requiredPeak ? "READY TO DEPLOY" : "INSUFFICIENT SOL");
}

main().catch((err) => {
  console.error("Pre-flight check failed:", err.message);
  process.exit(1);
});
`;
}

export function generateDeployOutput(config: DeployConfig, format: OutputFormat): string {
  if (format === 'anchor-toml') return buildAnchorToml(config);
  if (format === 'preflight-mjs') return buildPreflightNodeScript(config);
  return buildShellScript(config);
}
