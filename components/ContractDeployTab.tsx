'use client';

import { useState, useMemo, useCallback, useRef } from 'react';
import { Keypair } from '@solana/web3.js';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileCode2,
  KeyRound,
  RefreshCw,
  Terminal,
  Upload,
} from 'lucide-react';
import {
  type DeployAction,
  type DeployCluster,
  type DeployConfig,
  type OutputFormat,
  estimateProgramDeployCost,
  generateDeployOutput,
  getOutputFilename,
  lamportsToSol,
  sanitizeProgramName,
} from '@/lib/program-deploy';
import { validateSolanaAddress } from '@/lib/solana-recovery';
import { CopyButton } from './CopyButton';

interface ContractDeployTabProps {
  config: DeployConfig;
  onConfigChange: (next: DeployConfig) => void;
  recoveredPublicKey?: string | null;
}

const ACTION_OPTIONS: { id: DeployAction; label: string; summary: string }[] = [
  { id: 'deploy', label: 'Deploy New', summary: 'Upload compiled .so binary to a new Program ID' },
  { id: 'upgrade', label: 'Upgrade', summary: 'Push a new build to an existing deployed Program ID' },
  { id: 'set-authority', label: 'Authority', summary: 'Transfer upgrade control or lock as immutable' },
  { id: 'close-buffer', label: 'Close Buffer', summary: 'Reclaim SOL rent from failed or stale buffers' },
];

const SIZE_PRESETS = [
  { label: '120 KB', bytes: 120 * 1024 },
  { label: '280 KB', bytes: 280 * 1024 },
  { label: '512 KB', bytes: 512 * 1024 },
  { label: '1 MB', bytes: 1024 * 1024 },
];

function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function bytesToHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function ContractDeployTab({
  config,
  onConfigChange,
  recoveredPublicKey,
}: ContractDeployTabProps) {
  const [outputFormat, setOutputFormat] = useState<OutputFormat>('shell');
  const [loadedBinary, setLoadedBinary] = useState<{
    name: string;
    size: number;
    sha256: string;
  } | null>(null);
  const [generatedKeypair, setGeneratedKeypair] = useState<{
    publicKey: string;
    secretJson: string;
  } | null>(null);
  const [isHashing, setIsHashing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const update = useCallback(
    <K extends keyof DeployConfig>(key: K, value: DeployConfig[K]) => {
      onConfigChange({ ...config, [key]: value });
    },
    [config, onConfigChange]
  );

  const rentEstimate = useMemo(
    () => estimateProgramDeployCost(config.binarySizeBytes, config.priorityFeeMicroLamports),
    [config.binarySizeBytes, config.priorityFeeMicroLamports]
  );

  const outputCode = useMemo(
    () => generateDeployOutput(config, outputFormat),
    [config, outputFormat]
  );

  const filename = useMemo(
    () => getOutputFilename(config, outputFormat),
    [config, outputFormat]
  );

  const programIdCheck = useMemo(
    () => validateSolanaAddress(config.programId),
    [config.programId]
  );

  const authorityCheck = useMemo(
    () => validateSolanaAddress(config.newAuthority),
    [config.newAuthority]
  );

  const bufferCheck = useMemo(
    () => validateSolanaAddress(config.bufferAddress),
    [config.bufferAddress]
  );

  const handleBinaryFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      setIsHashing(true);
      try {
        const buffer = await file.arrayBuffer();
        let sha256 = 'Unavailable in this browser context';
        if (typeof crypto !== 'undefined' && crypto.subtle) {
          const digest = await crypto.subtle.digest('SHA-256', buffer);
          sha256 = bytesToHex(digest);
        }
        setLoadedBinary({ name: file.name, size: file.size, sha256 });
        const inferredName = file.name.replace(/\.so$/i, '');
        onConfigChange({
          ...config,
          binarySizeBytes: file.size,
          programName: inferredName ? sanitizeProgramName(inferredName) : config.programName,
          binaryPath: `target/deploy/${file.name}`,
        });
      } finally {
        setIsHashing(false);
      }
    },
    [config, onConfigChange]
  );

  const handleGenerateProgramKeypair = useCallback(async () => {
    const kp = await Keypair.generate();
    const pub = kp.publicKey.toBase58();
    const secretJson = `[${Array.from(kp.secretKey).join(',')}]`;
    setGeneratedKeypair({ publicKey: pub, secretJson });
    onConfigChange({
      ...config,
      programId: pub,
      programKeypairPath: `target/deploy/${sanitizeProgramName(config.programName)}-keypair.json`,
    });
  }, [config, onConfigChange]);

  const kbValue = Math.round(config.binarySizeBytes / 1024);

  return (
    <div className="space-y-8">
      {/* Rent & fee summary strip (full-width single row) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="space-y-0.5">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Rent-Exempt Cost Estimate
            </h2>
            <p className="text-xs text-slate-500">
              Calculated locally using Solana BPF Upgradeable Loader storage overhead and 6,960 lamports/byte.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {(config.binarySizeBytes / 1024).toFixed(1)} KB ELF binary
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pt-4">
          <div className="space-y-1">
            <p className="text-xs text-slate-500">Program Rent Reserve</p>
            <p className="font-mono text-xl font-semibold tabular-nums text-slate-900">
              {lamportsToSol(rentEstimate.totalDeployLamports, 4)} SOL
            </p>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              {rentEstimate.programDataBytes.toLocaleString()} bytes
            </p>
          </div>

          <div className="space-y-1">
            <p className="text-xs text-slate-500">Temp Upgrade Buffer</p>
            <p className="font-mono text-xl font-semibold tabular-nums text-slate-900">
              {lamportsToSol(rentEstimate.bufferRentLamports, 4)} SOL
            </p>
            <p className="text-xs text-slate-500">Reclaimed after upgrade</p>
          </div>

          <div className="space-y-1">
            <p className="text-xs text-slate-500">Est. Transaction Fees</p>
            <p className="font-mono text-xl font-semibold tabular-nums text-slate-900">
              {lamportsToSol(rentEstimate.estimatedTxFeesLamports, 5)} SOL
            </p>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              ~{rentEstimate.approxSignatures} chunked txs
            </p>
          </div>

          <div className="space-y-1">
            <p className="text-xs text-slate-500">Recommended Balance</p>
            <p className="font-mono text-xl font-semibold tabular-nums text-[#0F766E]">
              {rentEstimate.recommendedFundingSol.toFixed(4)} SOL
            </p>
            <p className="text-xs text-slate-500">Includes retry cushion</p>
          </div>
        </div>
      </section>

      {/* Main 2-column deployment workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left column: Deployment parameters */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold tracking-tight text-slate-900">
              Deployment Setup
            </h2>
            <p className="text-xs text-slate-500">
              Configure your compiled Solana program and generate ready-to-run commands.
            </p>
          </div>

          {/* Action selector */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-700">Action</span>
            <div className="grid grid-cols-2 gap-1.5">
              {ACTION_OPTIONS.map((opt) => {
                const active = config.action === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => update('action', opt.id)}
                    className={`px-3 py-2 text-left rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#F0FDFA] border-[#99F6E4]'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <p className="text-xs font-semibold text-slate-900">{opt.label}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">{opt.summary}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tool selector (Deploy / Upgrade only) */}
          {(config.action === 'deploy' || config.action === 'upgrade') && (
            <div className="space-y-2 pt-4 border-t border-slate-100">
              <span className="block text-xs font-medium text-slate-700">Toolchain</span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => update('tool', 'solana-cli')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    config.tool === 'solana-cli'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Solana CLI
                </button>
                <button
                  type="button"
                  onClick={() => update('tool', 'anchor')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    config.tool === 'anchor'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Anchor Framework
                </button>
              </div>
            </div>
          )}

          {/* Cluster selection */}
          <div className="space-y-3 pt-4 border-t border-slate-100">
            <span className="block text-xs font-medium text-slate-700">Target Cluster</span>
            <div className="grid grid-cols-5 gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  ['devnet', 'Devnet'],
                  ['mainnet-beta', 'Mainnet'],
                  ['testnet', 'Testnet'],
                  ['localnet', 'Local'],
                  ['custom', 'Custom'],
                ] as [DeployCluster, string][]
              ).map(([cluster, label]) => (
                <button
                  key={cluster}
                  type="button"
                  onClick={() => update('cluster', cluster)}
                  className={`px-1.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    config.cluster === cluster
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {config.cluster === 'custom' && (
              <input
                type="url"
                spellCheck={false}
                value={config.customRpcUrl}
                onChange={(e) => update('customRpcUrl', e.target.value)}
                placeholder="https://your-rpc-endpoint.example.com"
                className="w-full px-3.5 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
              />
            )}
          </div>

          {/* Program identity & local binary inspection */}
          <div className="space-y-4 pt-4 border-t border-slate-100">
            <div className="space-y-1.5">
              <label
                htmlFor="deploy-program-name"
                className="block text-xs font-medium text-slate-700"
              >
                Program name
              </label>
              <input
                id="deploy-program-name"
                type="text"
                spellCheck={false}
                value={config.programName}
                onChange={(e) => {
                  const raw = e.target.value;
                  const clean = sanitizeProgramName(raw);
                  onConfigChange({
                    ...config,
                    programName: raw,
                    binaryPath: `target/deploy/${clean}.so`,
                    programKeypairPath: `target/deploy/${clean}-keypair.json`,
                    idlPath: `target/idl/${clean}.json`,
                  });
                }}
                placeholder="my_program"
                className="w-full px-3.5 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
              />
            </div>

            {config.action !== 'close-buffer' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="deploy-program-id"
                    className="text-xs font-medium text-slate-700"
                  >
                    Program ID (Public Key)
                  </label>
                  {config.action === 'deploy' && (
                    <button
                      type="button"
                      onClick={handleGenerateProgramKeypair}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:text-[#115E59] cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className="w-3 h-3" aria-hidden="true" />
                      <span>Generate keypair</span>
                    </button>
                  )}
                </div>
                <input
                  id="deploy-program-id"
                  type="text"
                  spellCheck={false}
                  value={config.programId}
                  onChange={(e) => update('programId', e.target.value)}
                  placeholder="Base58 program address"
                  className={`w-full px-3.5 py-2 text-xs font-mono bg-slate-50 border rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 ${
                    programIdCheck.error
                      ? 'border-red-300 focus:border-red-400 focus:ring-red-100'
                      : programIdCheck.valid
                      ? 'border-teal-300 focus:border-[#0F766E] focus:ring-[#0F766E]/15'
                      : 'border-slate-200 focus:border-[#0F766E] focus:ring-[#0F766E]/15'
                  }`}
                />
                {programIdCheck.error ? (
                  <p className="flex items-center gap-1.5 text-xs text-red-700">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{programIdCheck.error}</span>
                  </p>
                ) : programIdCheck.valid ? (
                  <p className="flex items-center gap-1.5 text-xs text-[#0F766E]">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Valid Base58 Program ID</span>
                  </p>
                ) : null}

                {generatedKeypair && (
                  <div className="px-3.5 py-3 bg-[#F0FDFA] border border-[#99F6E4] rounded-lg space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F766E]">
                        <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>New program keypair generated</span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile(
                            `${sanitizeProgramName(config.programName)}-keypair.json`,
                            generatedKeypair.secretJson,
                            'application/json;charset=utf-8'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Download className="w-3 h-3" aria-hidden="true" />
                        <span>Save JSON</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Save this file to <code className="font-mono text-slate-800">{config.programKeypairPath}</code> so your deployment matches this exact Program ID. Secret stays in memory only.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Local .so binary inspector for exact rent + SHA-256 */}
            {(config.action === 'deploy' || config.action === 'upgrade') && (
              <div className="space-y-2.5 pt-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700">
                    Binary size ({kbValue} KB)
                  </span>
                  <div className="flex items-center gap-1">
                    {SIZE_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setLoadedBinary(null);
                          update('binarySizeBytes', preset.bytes);
                        }}
                        className="px-2 py-0.5 text-[11px] font-mono text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded transition-colors cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="range"
                  min={10 * 1024}
                  max={2 * 1024 * 1024}
                  step={1024}
                  value={Math.min(2 * 1024 * 1024, Math.max(10 * 1024, config.binarySizeBytes))}
                  onChange={(e) => {
                    setLoadedBinary(null);
                    update('binarySizeBytes', Number(e.target.value));
                  }}
                  className="w-full accent-[#0F766E] cursor-pointer"
                />

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".so,application/octet-stream"
                  onChange={handleBinaryFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full px-3.5 py-2.5 flex items-center justify-center gap-2 text-xs font-medium text-slate-700 bg-slate-50 border border-dashed border-slate-300 hover:border-[#0F766E] hover:bg-[#F0FDFA]/50 rounded-lg transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {isHashing
                      ? 'Computing SHA-256…'
                      : loadedBinary
                      ? `Inspecting ${loadedBinary.name} (${loadedBinary.size.toLocaleString()} bytes)`
                      : 'Inspect local .so binary for exact rent & SHA-256'}
                  </span>
                </button>
                {loadedBinary && (
                  <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-slate-600">SHA-256 checksum</span>
                      <CopyButton value={loadedBinary.sha256} label="Copy" variant="subtle" />
                    </div>
                    <p className="text-[11px] font-mono text-slate-800 break-all tabular-nums">
                      {loadedBinary.sha256}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Action-specific inputs */}
            {config.action === 'set-authority' && (
              <div className="space-y-3 pt-2">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-medium text-slate-700">Make program immutable (--final)</p>
                    <p className="text-xs text-slate-500">Permanently disables future upgrades</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.makeImmutable}
                    onChange={(e) => update('makeImmutable', e.target.checked)}
                    className="w-4 h-4 accent-[#0F766E] rounded cursor-pointer"
                  />
                </label>

                {!config.makeImmutable && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="deploy-new-authority"
                      className="block text-xs font-medium text-slate-700"
                    >
                      New upgrade authority address
                    </label>
                    <input
                      id="deploy-new-authority"
                      type="text"
                      spellCheck={false}
                      value={config.newAuthority}
                      onChange={(e) => update('newAuthority', e.target.value)}
                      placeholder="Squads multisig or hardware wallet pubkey"
                      className={`w-full px-3.5 py-2 text-xs font-mono bg-slate-50 border rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 ${
                        authorityCheck.error
                          ? 'border-red-300 focus:ring-red-100'
                          : 'border-slate-200 focus:border-[#0F766E] focus:ring-[#0F766E]/15'
                      }`}
                    />
                    {authorityCheck.error && (
                      <p className="text-xs text-red-700">{authorityCheck.error}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {config.action === 'close-buffer' && (
              <div className="space-y-1.5 pt-2">
                <label
                  htmlFor="deploy-buffer-address"
                  className="block text-xs font-medium text-slate-700"
                >
                  Buffer account address
                </label>
                <input
                  id="deploy-buffer-address"
                  type="text"
                  spellCheck={false}
                  value={config.bufferAddress}
                  onChange={(e) => update('bufferAddress', e.target.value)}
                  placeholder="Base58 buffer pubkey from --buffers"
                  className={`w-full px-3.5 py-2 text-xs font-mono bg-slate-50 border rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 ${
                    bufferCheck.error
                      ? 'border-red-300 focus:ring-red-100'
                      : 'border-slate-200 focus:border-[#0F766E] focus:ring-[#0F766E]/15'
                  }`}
                />
                {bufferCheck.error && (
                  <p className="text-xs text-red-700">{bufferCheck.error}</p>
                )}
              </div>
            )}
          </div>

          {/* Wallet & fee tuning */}
          <div className="space-y-4 pt-4 border-t border-slate-100">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="deploy-wallet-path"
                  className="text-xs font-medium text-slate-700"
                >
                  Deployer keypair file path
                </label>
                {recoveredPublicKey && (
                  <span className="text-[11px] font-mono text-[#0F766E]">
                    Synced {recoveredPublicKey.slice(0, 4)}…{recoveredPublicKey.slice(-4)}
                  </span>
                )}
              </div>
              <input
                id="deploy-wallet-path"
                type="text"
                spellCheck={false}
                value={config.walletPath}
                onChange={(e) => update('walletPath', e.target.value)}
                className="w-full px-3.5 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
              />
            </div>

            {(config.action === 'deploy' || config.action === 'upgrade') &&
              config.tool === 'solana-cli' && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="deploy-priority-fee"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Priority fee (µLamports)
                    </label>
                    <input
                      id="deploy-priority-fee"
                      type="number"
                      min={0}
                      step={500}
                      value={config.priorityFeeMicroLamports}
                      onChange={(e) =>
                        update('priorityFeeMicroLamports', Number(e.target.value))
                      }
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="deploy-max-retries"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Max sign attempts
                    </label>
                    <input
                      id="deploy-max-retries"
                      type="number"
                      min={1}
                      max={1000}
                      value={config.maxSignAttempts}
                      onChange={(e) => update('maxSignAttempts', Number(e.target.value))}
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                    />
                  </div>
                </div>
              )}

            {(config.action === 'deploy' || config.action === 'upgrade') &&
              config.tool === 'anchor' && (
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-medium text-slate-700">Include Anchor IDL command</p>
                    <p className="text-xs text-slate-500">
                      Publish <code className="font-mono">{config.idlPath}</code> on-chain
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.includeIdlCommand}
                    onChange={(e) => update('includeIdlCommand', e.target.checked)}
                    className="w-4 h-4 accent-[#0F766E] rounded cursor-pointer"
                  />
                </label>
              )}

            {(config.action === 'deploy' || config.action === 'upgrade') &&
              config.tool === 'solana-cli' && (
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-medium text-slate-700">Use finalized commitment</p>
                    <p className="text-xs text-slate-500">Slower but reduces rollback risk on mainnet</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.useFinalizedCommitment}
                    onChange={(e) => update('useFinalizedCommitment', e.target.checked)}
                    className="w-4 h-4 accent-[#0F766E] rounded cursor-pointer"
                  />
                </label>
              )}
          </div>
        </section>

        {/* Right column: Command / Anchor.toml / Pre-flight Node.js script */}
        <section className="lg:col-span-7 space-y-6">
          <div className="bg-[#0F172A] rounded-xl overflow-hidden border border-slate-800">
            <div className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800">
              <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-lg border border-slate-800">
                {(
                  [
                    ['shell', 'CLI Script'],
                    ['anchor-toml', 'Anchor.toml'],
                    ['preflight-mjs', 'Pre-flight .mjs'],
                  ] as [OutputFormat, string][]
                ).map(([fmt, label]) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setOutputFormat(fmt)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      outputFormat === fmt
                        ? 'bg-slate-700 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <CopyButton value={outputCode} label="Copy" variant="dark" />
                <button
                  type="button"
                  onClick={() => downloadTextFile(filename, outputCode)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-white hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{filename}</span>
                </button>
              </div>
            </div>

            <div className="px-5 py-2 border-b border-slate-800/80 flex items-center gap-2 text-[11px] font-mono text-slate-400">
              {outputFormat === 'anchor-toml' ? (
                <FileCode2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Terminal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{filename}</span>
            </div>

            <pre className="p-5 overflow-x-auto max-h-[540px] overflow-y-auto scrollbar-subtle text-[13px] leading-relaxed font-mono text-slate-100">
              <code>{outputCode}</code>
            </pre>
          </div>

          {/* Practical pre-flight checklist */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Deployment Checklist
            </h3>
            <ol className="space-y-2 text-sm text-slate-600 list-decimal list-inside leading-relaxed">
              <li>
                Export your recovered wallet JSON from the <strong className="text-slate-900">Recover &amp; Export</strong> tab to <code className="font-mono text-xs text-slate-800">{config.walletPath}</code> and set <code className="font-mono text-xs text-slate-800">chmod 600</code>.
              </li>
              <li>
                Fund the wallet with at least <strong className="text-slate-900 font-mono tabular-nums">{rentEstimate.recommendedFundingSol.toFixed(4)} SOL</strong> on {config.cluster === 'custom' ? 'your custom RPC cluster' : config.cluster}.
              </li>
              <li>
                Test on <code className="font-mono text-xs text-slate-800">devnet</code> before deploying to mainnet, and keep a backup of the program keypair JSON if you need deterministic upgrades.
              </li>
              <li>
                If a deployment is interrupted, switch the action above to <strong className="text-slate-900">Close Buffer</strong> to reclaim the temporary buffer rent.
              </li>
            </ol>
          </div>
        </section>
      </div>
    </div>
  );
}
