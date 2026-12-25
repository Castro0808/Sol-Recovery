export type ScriptMode = 'inspect' | 'sweep-sol' | 'transfer-spl' | 'scan';
export type SecretInputSource = 'mnemonic' | 'private-key';
export type SecretSupplyMethod = 'prompt' | 'env';
export type SolanaCluster = 'mainnet-beta' | 'devnet' | 'testnet' | 'custom';

export interface ScriptConfig {
  mode: ScriptMode;
  source: SecretInputSource;
  supplyMethod: SecretSupplyMethod;
  cluster: SolanaCluster;
  customRpcUrl: string;
  derivationPath: string;
  pathTemplate: string;
  scanCount: number;
  destination: string;
  reserveLamports: number;
  dryRun: boolean;
  tokenMint: string;
  tokenDecimals: number;
  printSecret: boolean;
}

export function getInstallCommand(mode: ScriptMode): string {
  const base = 'npm install @solana/web3.js@1 bip39 ed25519-hd-key bs58';
  if (mode === 'transfer-spl') {
    return `${base} @solana/spl-token`;
  }
  return base;
}

export function getScriptFilename(mode: ScriptMode): string {
  switch (mode) {
    case 'inspect':
      return 'recover-solana-keys.mjs';
    case 'sweep-sol':
      return 'sweep-solana-sol.mjs';
    case 'transfer-spl':
      return 'transfer-solana-spl.mjs';
    case 'scan':
      return 'scan-solana-paths.mjs';
  }
}

function getRpcExpression(cluster: SolanaCluster, customRpcUrl: string): string {
  if (cluster === 'custom') {
    const safeUrl = customRpcUrl.trim() || 'https://api.mainnet-beta.solana.com';
    return `process.env.SOLANA_RPC_URL || ${JSON.stringify(safeUrl)}`;
  }
  return `process.env.SOLANA_RPC_URL || clusterApiUrl(${JSON.stringify(cluster)})`;
}

function buildSecretLoaderSnippet(source: SecretInputSource, supplyMethod: SecretSupplyMethod): string {
  if (supplyMethod === 'env') {
    if (source === 'mnemonic') {
      return `function readSecret() {
  const mnemonic = (process.env.SOLANA_MNEMONIC || "").trim();
  if (!mnemonic) {
    throw new Error("Set SOLANA_MNEMONIC in your environment before running this script.");
  }
  return mnemonic;
}`;
    }
    return `function readSecret() {
  const privateKey = (process.env.SOLANA_PRIVATE_KEY || "").trim();
  if (!privateKey) {
    throw new Error("Set SOLANA_PRIVATE_KEY in your environment before running this script.");
  }
  return privateKey;
}`;
  }

  const label = source === 'mnemonic'
    ? 'Enter 12/24-word BIP39 mnemonic (input hidden): '
    : 'Enter Base58 private key (input hidden): ';

  return `function readSecret() {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });
    const originalWrite = rl._writeToOutput;
    rl._writeToOutput = function (str) {
      if (str.includes("\\n") || str.includes("\\r")) {
        originalWrite.call(rl, str);
      }
    };
    rl.question(${JSON.stringify(label)}, (answer) => {
      rl.close();
      process.stdout.write("\\n");
      resolve(answer.trim());
    });
  });
}`;
}

function buildKeypairRecoveryHelper(source: SecretInputSource, derivationPath: string): string {
  if (source === 'mnemonic') {
    return `async function recoverKeypair(mnemonic, path = ${JSON.stringify(derivationPath)}, passphrase = "") {
  if (!bip39.validateMnemonic(mnemonic)) {
    throw new Error("Invalid BIP39 mnemonic phrase.");
  }
  const seed = await bip39.mnemonicToSeed(mnemonic, passphrase);
  const derivedSeed = derivePath(path, seed.toString("hex")).key;
  return Keypair.fromSeed(derivedSeed);
}`;
  }

  return `async function recoverKeypair(base58Key) {
  const secretKey = bs58.decode(base58Key);
  if (secretKey.length !== 64 && secretKey.length !== 32) {
    throw new Error(\`Expected 64-byte secret key or 32-byte seed, got \${secretKey.length} bytes.\`);
  }
  return secretKey.length === 64
    ? Keypair.fromSecretKey(secretKey)
    : Keypair.fromSeed(secretKey);
}`;
}

export function generateNodeScript(config: ScriptConfig): string {
  const needsWeb3Connection = config.mode !== 'inspect';
  const web3Imports = [
    'Keypair',
    ...(needsWeb3Connection ? ['Connection', 'clusterApiUrl'] : []),
    ...(config.mode === 'sweep-sol' ? ['PublicKey', 'SystemProgram', 'Transaction'] : []),
    ...(config.mode === 'transfer-spl' ? ['PublicKey'] : []),
  ].join(', ');

  const lines: string[] = [
    `import { ${web3Imports} } from "@solana/web3.js";`,
  ];

  if (config.source === 'mnemonic' || config.mode === 'scan') {
    lines.push('import * as bip39 from "bip39";');
    lines.push('import { derivePath } from "ed25519-hd-key";');
  }
  if (config.mode === 'transfer-spl') {
    lines.push(
      'import { getOrCreateAssociatedTokenAccount, getAccount, transfer } from "@solana/spl-token";'
    );
  }
  lines.push('import bs58 from "bs58";');
  if (config.supplyMethod === 'prompt') {
    lines.push('import readline from "node:readline";');
  }

  const secretReadCall = config.supplyMethod === 'prompt' ? 'await readSecret()' : 'readSecret()';
  const rpcExpr = getRpcExpression(config.cluster, config.customRpcUrl);
  const destinationLiteral = JSON.stringify(
    config.destination.trim() || 'REPLACE_WITH_DESTINATION_PUBLIC_KEY'
  );

  if (config.mode === 'inspect') {
    return `${lines.join('\n')}

const DERIVATION_PATH = ${JSON.stringify(config.derivationPath)};

${buildSecretLoaderSnippet(config.source, config.supplyMethod)}

${buildKeypairRecoveryHelper(config.source, config.derivationPath)}

async function main() {
  const secret = ${secretReadCall};
  const keypair = await recoverKeypair(secret${config.source === 'mnemonic' ? ', DERIVATION_PATH, process.env.SOLANA_PASSPHRASE || ""' : ''});

  console.log("Public Key (Base58):", keypair.publicKey.toBase58());
${
  config.printSecret
    ? `  console.log("Private Key (Base58 - Phantom/Solflare):", bs58.encode(keypair.secretKey));
  console.log("Secret Key (Hex):", Buffer.from(keypair.secretKey).toString("hex"));
  console.log("Solana CLI JSON Array:", JSON.stringify(Array.from(keypair.secretKey)));`
    : `  console.log("Secret output disabled. Re-enable export output if you need Phantom/Solflare Base58.");`
}
}

main().catch((err) => {
  console.error("Recovery failed:", err.message);
  process.exit(1);
});
`;
  }

  if (config.mode === 'scan') {
    const safeTemplate = config.pathTemplate.trim() || "m/44'/501'/{i}'/0'";
    const safeCount = Math.max(1, Math.min(50, config.scanCount || 10));
    return `${lines.join('\n')}

const RPC_URL = ${rpcExpr};
const PATH_TEMPLATE = ${JSON.stringify(safeTemplate)};
const ACCOUNT_COUNT = ${safeCount};

${buildSecretLoaderSnippet('mnemonic', config.supplyMethod)}

async function main() {
  const mnemonic = ${secretReadCall};
  if (!bip39.validateMnemonic(mnemonic)) {
    throw new Error("Invalid BIP39 mnemonic phrase.");
  }

  const seed = await bip39.mnemonicToSeed(mnemonic, process.env.SOLANA_PASSPHRASE || "");
  const seedHex = seed.toString("hex");
  const connection = new Connection(RPC_URL, "confirmed");

  console.log(\`Scanning \${ACCOUNT_COUNT} accounts via \${PATH_TEMPLATE}...\`);

  for (let i = 0; i < ACCOUNT_COUNT; i++) {
    const path = PATH_TEMPLATE.replace("{i}", String(i));
    const derived = derivePath(path, seedHex).key;
    const keypair = Keypair.fromSeed(derived);
    const lamports = await connection.getBalance(keypair.publicKey);
    const sol = (lamports / 1e9).toFixed(6);
    const marker = lamports > 0 ? " [FUNDED]" : "";
    console.log(\`#\${i}  \${path.padEnd(20)}  \${keypair.publicKey.toBase58()}  \${sol} SOL\${marker}\`);
  }
}

main().catch((err) => {
  console.error("Scan failed:", err.message);
  process.exit(1);
});
`;
  }

  if (config.mode === 'sweep-sol') {
    const reserve = Math.max(0, Math.floor(config.reserveLamports || 0));
    return `${lines.join('\n')}

const RPC_URL = ${rpcExpr};
const DESTINATION = new PublicKey(${destinationLiteral});
const EXTRA_RESERVE_LAMPORTS = ${reserve};
const DRY_RUN = ${config.dryRun ? 'true' : 'false'};

${buildSecretLoaderSnippet(config.source, config.supplyMethod)}

${buildKeypairRecoveryHelper(config.source, config.derivationPath)}

async function main() {
  const secret = ${secretReadCall};
  const sender = await recoverKeypair(secret${config.source === 'mnemonic' ? `, ${JSON.stringify(config.derivationPath)}, process.env.SOLANA_PASSPHRASE || ""` : ''});
  const connection = new Connection(RPC_URL, "confirmed");

  const balance = await connection.getBalance(sender.publicKey);
  console.log("Source Wallet:", sender.publicKey.toBase58());
  console.log("Current Balance:", (balance / 1e9).toFixed(9), "SOL");

  if (balance === 0) {
    console.log("Nothing to transfer.");
    return;
  }

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("finalized");
  const probeTx = new Transaction({
    recentBlockhash: blockhash,
    feePayer: sender.publicKey,
  }).add(
    SystemProgram.transfer({
      fromPubkey: sender.publicKey,
      toPubkey: DESTINATION,
      lamports: 1,
    })
  );

  const feeResult = await connection.getFeeForMessage(probeTx.compileMessage(), "confirmed");
  const networkFee = feeResult.value ?? 5000;
  const sendLamports = balance - networkFee - EXTRA_RESERVE_LAMPORTS;

  if (sendLamports <= 0) {
    throw new Error(\`Balance (\${balance} lamports) is insufficient to cover fee (\${networkFee}) + reserve (\${EXTRA_RESERVE_LAMPORTS}).\`);
  }

  console.log("Destination:", DESTINATION.toBase58());
  console.log("Estimated Fee:", networkFee, "lamports");
  console.log("Amount to Send:", (sendLamports / 1e9).toFixed(9), "SOL");

  if (DRY_RUN) {
    console.log("DRY_RUN is enabled — no transaction was broadcast.");
    return;
  }

  const tx = new Transaction({
    recentBlockhash: blockhash,
    feePayer: sender.publicKey,
  }).add(
    SystemProgram.transfer({
      fromPubkey: sender.publicKey,
      toPubkey: DESTINATION,
      lamports: sendLamports,
    })
  );

  tx.sign(sender);
  const signature = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");

  console.log("Confirmed Signature:", signature);
}

main().catch((err) => {
  console.error("Transfer failed:", err.message);
  process.exit(1);
});
`;
  }

  // SPL token transfer
  const mintLiteral = JSON.stringify(
    config.tokenMint.trim() || 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
  );
  const decimals = Math.max(0, Math.min(18, Math.floor(config.tokenDecimals ?? 6)));

  return `${lines.join('\n')}

const RPC_URL = ${rpcExpr};
const TOKEN_MINT = new PublicKey(${mintLiteral});
const DESTINATION_OWNER = new PublicKey(${destinationLiteral});
const TOKEN_DECIMALS = ${decimals};
const DRY_RUN = ${config.dryRun ? 'true' : 'false'};

${buildSecretLoaderSnippet(config.source, config.supplyMethod)}

${buildKeypairRecoveryHelper(config.source, config.derivationPath)}

async function main() {
  const secret = ${secretReadCall};
  const sender = await recoverKeypair(secret${config.source === 'mnemonic' ? `, ${JSON.stringify(config.derivationPath)}, process.env.SOLANA_PASSPHRASE || ""` : ''});
  const connection = new Connection(RPC_URL, "confirmed");

  console.log("Source Wallet:", sender.publicKey.toBase58());
  console.log("Token Mint:", TOKEN_MINT.toBase58());

  const sourceAta = await getOrCreateAssociatedTokenAccount(
    connection,
    sender,
    TOKEN_MINT,
    sender.publicKey
  );
  const sourceAccount = await getAccount(connection, sourceAta.address);

  if (sourceAccount.amount === 0n) {
    console.log("Token balance is zero. Nothing to transfer.");
    return;
  }

  const displayAmount = Number(sourceAccount.amount) / 10 ** TOKEN_DECIMALS;
  console.log("Token Balance:", displayAmount, \`(raw: \${sourceAccount.amount.toString()})\`);

  if (DRY_RUN) {
    console.log("DRY_RUN is enabled — no SPL transfer was broadcast.");
    return;
  }

  const destAta = await getOrCreateAssociatedTokenAccount(
    connection,
    sender,
    TOKEN_MINT,
    DESTINATION_OWNER
  );

  const signature = await transfer(
    connection,
    sender,
    sourceAta.address,
    destAta.address,
    sender.publicKey,
    sourceAccount.amount
  );

  console.log("Confirmed SPL Transfer Signature:", signature);
}

main().catch((err) => {
  console.error("SPL transfer failed:", err.message);
  process.exit(1);
});
`;
}

export function getRunInstructions(config: ScriptConfig): string[] {
  const file = getScriptFilename(config.mode);
  const steps = [
    `Run ${getInstallCommand(config.mode)} in a local folder.`,
    `Save the generated code as ${file}.`,
  ];
  if (config.supplyMethod === 'env') {
    const envName = config.source === 'mnemonic' ? 'SOLANA_MNEMONIC' : 'SOLANA_PRIVATE_KEY';
    steps.push(`Pass your secret via environment variable: ${envName}="..." node ${file}`);
  } else {
    steps.push(`Run node ${file} and paste your secret when prompted (characters stay hidden).`);
  }
  return steps;
}
