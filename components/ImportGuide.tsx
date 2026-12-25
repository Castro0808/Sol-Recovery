'use client';

import { DERIVATION_PRESETS } from '@/lib/solana-recovery';
import { ShieldCheck } from 'lucide-react';

export function ImportGuide() {
  return (
    <div className="space-y-10">
      {/* Wallet import instructions */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <article className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="space-y-1">
            <p className="text-xs text-slate-500">01 · Browser & Mobile</p>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Phantom Wallet
            </h3>
          </div>
          <ol className="space-y-2.5 text-sm text-slate-600 leading-relaxed list-decimal list-inside">
            <li>Open Phantom and select your account menu in the top-left corner.</li>
            <li>Choose Add / Connect Wallet, then select Import Private Key.</li>
            <li>Assign a label and paste the <strong>Base58 Private Key</strong> from the Recover tab.</li>
            <li>Confirm the displayed public address matches before transferring funds.</li>
          </ol>
        </article>

        <article className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="space-y-1">
            <p className="text-xs text-slate-500">02 · Browser & Mobile</p>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Solflare Wallet
            </h3>
          </div>
          <ol className="space-y-2.5 text-sm text-slate-600 leading-relaxed list-decimal list-inside">
            <li>Open Solflare and click Manage Accounts or the profile icon.</li>
            <li>Select Add Wallet, then choose Import Private Key or Recovery Phrase.</li>
            <li>Paste the <strong>Base58 Private Key</strong> (or upload your CLI JSON array file).</li>
            <li>Verify your SOL address and token balances appear as expected.</li>
          </ol>
        </article>

        <article className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="space-y-1">
            <p className="text-xs text-slate-500">03 · Terminal</p>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Solana CLI
            </h3>
          </div>
          <ol className="space-y-2.5 text-sm text-slate-600 leading-relaxed list-decimal list-inside">
            <li>Download the 64-byte JSON keypair file from the Recover tab.</li>
            <li>Move it to <code className="font-mono text-xs text-slate-800">~/.config/solana/id.json</code> with strict permissions (<code className="font-mono text-xs text-slate-800">chmod 600</code>).</li>
            <li>Run <code className="font-mono text-xs text-slate-800">solana address</code> to verify the public key matches.</li>
            <li>Check balance with <code className="font-mono text-xs text-slate-800">solana balance</code>.</li>
          </ol>
        </article>
      </section>

      {/* Derivation path reference table */}
      <section id="derivation-paths" className="bg-white border border-slate-200 rounded-xl overflow-hidden scroll-mt-24">
        <div className="px-6 py-5 border-b border-slate-100 space-y-1">
          <h3 className="font-display text-lg font-semibold text-slate-900">
            Common Solana Derivation Paths
          </h3>
          <p className="text-sm text-slate-600">
            If a recovered seed phrase shows a zero balance, try switching paths. Different wallets historically derived different accounts from the same 12 or 24 words.
          </p>
        </div>

        <div className="overflow-x-auto scrollbar-subtle">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                <th className="py-3 pl-6 pr-4">Preset</th>
                <th className="py-3 px-4">Template</th>
                <th className="py-3 px-4">Common Wallets</th>
                <th className="py-3 pl-4 pr-6">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {DERIVATION_PRESETS.map((preset) => (
                <tr key={preset.id} className="align-top">
                  <td className="py-3.5 pl-6 pr-4 font-medium text-slate-900 whitespace-nowrap">
                    {preset.label}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs tabular-nums text-[#0F766E] whitespace-nowrap">
                    {preset.template}
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">{preset.wallets}</td>
                  <td className="py-3.5 pl-4 pr-6 text-slate-600">{preset.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Safe offline practices */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-[#0F766E] shrink-0" aria-hidden="true" />
          <h3 className="font-display text-base font-semibold text-slate-900">
            Offline Recovery Checklist
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3 text-sm text-slate-600 leading-relaxed">
          <p>
            <strong className="text-slate-900">Test with throwaway entropy first:</strong> use the built-in test phrase generator to confirm your workflow and Phantom/Solflare import steps before touching a funded wallet.
          </p>
          <p>
            <strong className="text-slate-900">Use dry-run before sweeping:</strong> keep <code className="font-mono text-xs text-slate-800">DRY_RUN = true</code> in the Node.js script on your first run to verify the exact source balance, destination address, and fee deduction.
          </p>
          <p>
            <strong className="text-slate-900">Avoid hardcoded secrets:</strong> the script generator reads your mnemonic or private key from a hidden terminal prompt or environment variable so it is never saved in shell source files.
          </p>
          <p>
            <strong className="text-slate-900">Clear browser memory afterward:</strong> click Clear Session in the top bar once finished and close the tab so derived keys do not linger in browser memory or clipboard history.
          </p>
        </div>
      </section>
    </div>
  );
}
