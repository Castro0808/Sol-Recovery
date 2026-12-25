'use client';

import { useMemo } from 'react';
import { AlertCircle, CheckCircle2, Download, Terminal } from 'lucide-react';
import {
  type ScriptConfig,
  type ScriptMode,
  type SolanaCluster,
  generateNodeScript,
  getInstallCommand,
  getRunInstructions,
  getScriptFilename,
} from '@/lib/node-scripts';
import { validateSolanaAddress } from '@/lib/solana-recovery';
import { CopyButton } from './CopyButton';

interface ScriptBuilderProps {
  config: ScriptConfig;
  onConfigChange: (next: ScriptConfig) => void;
}

const SCRIPT_MODES: { id: ScriptMode; label: string; description: string }[] = [
  {
    id: 'inspect',
    label: 'Recover & Inspect',
    description: 'Print public address and optional Phantom/Solflare secret formats',
  },
  {
    id: 'sweep-sol',
    label: 'Transfer All SOL',
    description: 'Compute exact network fee and sweep remaining SOL balance',
  },
  {
    id: 'transfer-spl',
    label: 'Transfer SPL Token',
    description: 'Look up Associated Token Accounts and send full token balance',
  },
  {
    id: 'scan',
    label: 'Batch Scanner',
    description: 'Check SOL balances across account indices 0..N',
  },
];

function downloadScript(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/javascript;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ScriptBuilder({ config, onConfigChange }: ScriptBuilderProps) {
  const update = <K extends keyof ScriptConfig>(key: K, value: ScriptConfig[K]) => {
    onConfigChange({ ...config, [key]: value });
  };

  const scriptCode = useMemo(() => generateNodeScript(config), [config]);
  const installCmd = useMemo(() => getInstallCommand(config.mode), [config.mode]);
  const filename = useMemo(() => getScriptFilename(config.mode), [config.mode]);
  const instructions = useMemo(() => getRunInstructions(config), [config]);

  const destinationCheck = useMemo(
    () => validateSolanaAddress(config.destination),
    [config.destination]
  );

  const mintCheck = useMemo(
    () => validateSolanaAddress(config.tokenMint),
    [config.tokenMint]
  );

  const needsDestination = config.mode === 'sweep-sol' || config.mode === 'transfer-spl';
  const needsRpc = config.mode !== 'inspect';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Configuration panel */}
      <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-semibold tracking-tight text-slate-900">
            Script Configuration
          </h2>
          <p className="text-xs text-slate-500">
            Generates a standalone ES module script you run locally with Node.js.
          </p>
        </div>

        {/* Script mode selector */}
        <div className="space-y-2">
          <span className="block text-xs font-medium text-slate-700">Task</span>
          <div className="grid grid-cols-1 gap-1.5">
            {SCRIPT_MODES.map((m) => {
              const active = config.mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => update('mode', m.id)}
                  className={`px-3 py-2.5 text-left rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#F0FDFA] border-[#99F6E4]'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <p className="text-xs font-semibold text-slate-900">{m.label}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{m.description}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Secret source & supply strategy */}
        <div className="space-y-4 pt-4 border-t border-slate-100">
          {config.mode !== 'scan' && (
            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-700">Recovery source</span>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => update('source', 'mnemonic')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    config.source === 'mnemonic'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Seed Phrase
                </button>
                <button
                  type="button"
                  onClick={() => update('source', 'private-key')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    config.source === 'private-key'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Base58 Key
                </button>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-700">
              How the script reads your secret
            </span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => update('supplyMethod', 'prompt')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  config.supplyMethod === 'prompt'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Hidden Prompt
              </button>
              <button
                type="button"
                onClick={() => update('supplyMethod', 'env')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  config.supplyMethod === 'env'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Env Variable
              </button>
            </div>
          </div>

          {(config.source === 'mnemonic' || config.mode === 'scan') && (
            <div className="space-y-1.5">
              <label
                htmlFor="script-path-input"
                className="block text-xs font-medium text-slate-700"
              >
                {config.mode === 'scan' ? 'Path template ({i} for index)' : 'Derivation path'}
              </label>
              <input
                id="script-path-input"
                type="text"
                spellCheck={false}
                value={config.mode === 'scan' ? config.pathTemplate : config.derivationPath}
                onChange={(e) =>
                  config.mode === 'scan'
                    ? update('pathTemplate', e.target.value)
                    : update('derivationPath', e.target.value)
                }
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
              />
            </div>
          )}

          {config.mode === 'scan' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="scan-count-input"
                  className="text-xs font-medium text-slate-700"
                >
                  Accounts to scan
                </label>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {config.scanCount}
                </span>
              </div>
              <input
                id="scan-count-input"
                type="range"
                min={1}
                max={30}
                value={config.scanCount}
                onChange={(e) => update('scanCount', Number(e.target.value))}
                className="w-full accent-[#0F766E] cursor-pointer"
              />
            </div>
          )}

          {config.mode === 'inspect' && (
            <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer">
              <div>
                <p className="text-xs font-medium text-slate-700">Print secret key formats</p>
                <p className="text-xs text-slate-500">Include Base58, Hex, and CLI JSON output</p>
              </div>
              <input
                type="checkbox"
                checked={config.printSecret}
                onChange={(e) => update('printSecret', e.target.checked)}
                className="w-4 h-4 accent-[#0F766E] rounded cursor-pointer"
              />
            </label>
          )}
        </div>

        {/* Network / RPC settings */}
        {needsRpc && (
          <div className="space-y-4 pt-4 border-t border-slate-100">
            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-700">Cluster / RPC</span>
              <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    ['mainnet-beta', 'Mainnet'],
                    ['devnet', 'Devnet'],
                    ['testnet', 'Testnet'],
                    ['custom', 'Custom'],
                  ] as [SolanaCluster, string][]
                ).map(([cluster, label]) => (
                  <button
                    key={cluster}
                    type="button"
                    onClick={() => update('cluster', cluster)}
                    className={`px-2 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      config.cluster === cluster
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {config.cluster === 'custom' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="custom-rpc-input"
                  className="block text-xs font-medium text-slate-700"
                >
                  Custom RPC endpoint URL
                </label>
                <input
                  id="custom-rpc-input"
                  type="url"
                  spellCheck={false}
                  value={config.customRpcUrl}
                  onChange={(e) => update('customRpcUrl', e.target.value)}
                  placeholder="https://your-rpc-endpoint.example.com"
                  className="w-full px-3.5 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                />
              </div>
            )}
          </div>
        )}

        {/* Transfer parameters */}
        {needsDestination && (
          <div className="space-y-4 pt-4 border-t border-slate-100">
            <div className="space-y-1.5">
              <label
                htmlFor="destination-address-input"
                className="block text-xs font-medium text-slate-700"
              >
                Destination Solana wallet address
              </label>
              <input
                id="destination-address-input"
                type="text"
                spellCheck={false}
                value={config.destination}
                onChange={(e) => update('destination', e.target.value)}
                placeholder="Paste recipient Base58 public key"
                className={`w-full px-3.5 py-2 text-xs font-mono bg-slate-50 border rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 ${
                  destinationCheck.error
                    ? 'border-red-300 focus:border-red-400 focus:ring-red-100'
                    : destinationCheck.valid
                    ? 'border-teal-300 focus:border-[#0F766E] focus:ring-[#0F766E]/15'
                    : 'border-slate-200 focus:border-[#0F766E] focus:ring-[#0F766E]/15'
                }`}
              />
              {destinationCheck.error ? (
                <p className="flex items-center gap-1.5 text-xs text-red-700">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{destinationCheck.error}</span>
                </p>
              ) : destinationCheck.valid ? (
                <p className="flex items-center gap-1.5 text-xs text-[#0F766E]">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Valid Base58 public key</span>
                </p>
              ) : null}
            </div>

            {config.mode === 'transfer-spl' && (
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2 space-y-1.5">
                  <label
                    htmlFor="token-mint-input"
                    className="block text-xs font-medium text-slate-700"
                  >
                    SPL token mint address
                  </label>
                  <input
                    id="token-mint-input"
                    type="text"
                    spellCheck={false}
                    value={config.tokenMint}
                    onChange={(e) => update('tokenMint', e.target.value)}
                    placeholder="EPjFWdd5..."
                    className={`w-full px-3 py-2 text-xs font-mono bg-slate-50 border rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 ${
                      mintCheck.error
                        ? 'border-red-300 focus:ring-red-100'
                        : 'border-slate-200 focus:border-[#0F766E] focus:ring-[#0F766E]/15'
                    }`}
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="token-decimals-input"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Decimals
                  </label>
                  <input
                    id="token-decimals-input"
                    type="number"
                    min={0}
                    max={18}
                    value={config.tokenDecimals}
                    onChange={(e) => update('tokenDecimals', Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                  />
                </div>
              </div>
            )}

            {config.mode === 'sweep-sol' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="reserve-lamports-input"
                  className="block text-xs font-medium text-slate-700"
                >
                  Extra reserve buffer (lamports)
                </label>
                <input
                  id="reserve-lamports-input"
                  type="number"
                  min={0}
                  step={1000}
                  value={config.reserveLamports}
                  onChange={(e) => update('reserveLamports', Number(e.target.value))}
                  className="w-full px-3.5 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
                />
                <p className="text-xs text-slate-500">
                  Network fee is already subtracted automatically. Leave at 0 to sweep all remaining SOL.
                </p>
              </div>
            )}

            <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer">
              <div>
                <p className="text-xs font-medium text-slate-700">Enable dry-run safety check</p>
                <p className="text-xs text-slate-500">Prints balances and fees without broadcasting</p>
              </div>
              <input
                type="checkbox"
                checked={config.dryRun}
                onChange={(e) => update('dryRun', e.target.checked)}
                className="w-4 h-4 accent-[#0F766E] rounded cursor-pointer"
              />
            </label>
          </div>
        )}
      </section>

      {/* Code output & run instructions */}
      <section className="lg:col-span-7 space-y-6">
        <div className="bg-[#0F172A] rounded-xl overflow-hidden border border-slate-800">
          <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800">
            <div className="flex items-center gap-2 text-xs font-mono text-slate-300">
              <Terminal className="w-4 h-4 text-slate-400" aria-hidden="true" />
              <span>{filename}</span>
            </div>
            <div className="flex items-center gap-2">
              <CopyButton value={scriptCode} label="Copy Script" variant="dark" />
              <button
                type="button"
                onClick={() => downloadScript(filename, scriptCode)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-white hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download .mjs</span>
              </button>
            </div>
          </div>

          <pre className="p-5 overflow-x-auto max-h-[540px] overflow-y-auto scrollbar-subtle text-[13px] leading-relaxed font-mono text-slate-100">
            <code>{scriptCode}</code>
          </pre>
        </div>

        {/* Install & run steps */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Install & Run Locally
            </h3>
            <span className="text-xs text-slate-500">Node.js 18+ · @solana/web3.js v1 compatible</span>
          </div>

          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            <code className="text-xs font-mono text-slate-800 overflow-x-auto whitespace-nowrap">
              {installCmd}
            </code>
            <CopyButton value={installCmd} label="Copy" />
          </div>

          <ol className="space-y-2 text-sm text-slate-600 list-decimal list-inside">
            {instructions.map((step, idx) => (
              <li key={idx} className="leading-relaxed">
                {step}
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}
