'use client';

import { useState, useCallback, useRef } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { ArrowRight, Check, RefreshCw, Shield, Trash2 } from 'lucide-react';
import {
  type DerivationPresetId,
  generateTestMnemonic,
} from '@/lib/solana-recovery';
import { type ScriptConfig } from '@/lib/node-scripts';
import { type DeployConfig } from '@/lib/program-deploy';
import { RecoverWorkbench, type RecoveryInputMode } from './RecoverWorkbench';
import { ScriptBuilder } from './ScriptBuilder';
import { ContractDeployTab } from './ContractDeployTab';
import { ImportGuide } from './ImportGuide';

type ActiveTab = 'recover' | 'scripts' | 'deploy' | 'guide';

const DEFAULT_SCRIPT_CONFIG: ScriptConfig = {
  mode: 'sweep-sol',
  source: 'mnemonic',
  supplyMethod: 'prompt',
  cluster: 'mainnet-beta',
  customRpcUrl: '',
  derivationPath: "m/44'/501'/0'/0'",
  pathTemplate: "m/44'/501'/{i}'/0'",
  scanCount: 10,
  destination: '',
  reserveLamports: 0,
  dryRun: true,
  tokenMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  tokenDecimals: 6,
  printSecret: true,
};

const DEFAULT_DEPLOY_CONFIG: DeployConfig = {
  tool: 'solana-cli',
  action: 'deploy',
  cluster: 'devnet',
  customRpcUrl: '',
  programName: 'my_program',
  binaryPath: 'target/deploy/my_program.so',
  programKeypairPath: 'target/deploy/my_program-keypair.json',
  programId: '',
  walletPath: '~/.config/solana/id.json',
  newAuthority: '',
  makeImmutable: false,
  bufferAddress: '',
  priorityFeeMicroLamports: 0,
  maxSignAttempts: 100,
  useFinalizedCommitment: false,
  includeIdlCommand: true,
  idlPath: 'target/idl/my_program.json',
  binarySizeBytes: 280 * 1024,
};

export function SolRecoverApp() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('recover');
  const [clearedNotice, setClearedNotice] = useState(false);

  // Recovery workbench state (kept strictly in React memory — never persisted to localStorage or network)
  const [inputMode, setInputMode] = useState<RecoveryInputMode>('mnemonic');
  const [mnemonicInput, setMnemonicInput] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [privateKeyInput, setPrivateKeyInput] = useState('');
  const [selectedPreset, setSelectedPreset] = useState<DerivationPresetId>('phantom-solflare');
  const [pathTemplate, setPathTemplate] = useState("m/44'/501'/{i}'/0'");
  const [accountCount, setAccountCount] = useState(5);

  // Script builder state
  const [scriptConfig, setScriptConfig] = useState<ScriptConfig>(DEFAULT_SCRIPT_CONFIG);

  // Contract deployment tab state
  const [deployConfig, setDeployConfig] = useState<DeployConfig>(DEFAULT_DEPLOY_CONFIG);
  const [recoveredPublicKey, setRecoveredPublicKey] = useState<string | null>(null);

  const workbenchRef = useRef<HTMLDivElement>(null);

  const scrollToWorkbench = useCallback(() => {
    workbenchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const handleNavClick = useCallback(
    (tab: ActiveTab, anchorId?: string) => {
      setActiveTab(tab);
      if (anchorId) {
        window.setTimeout(() => {
          document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);
      } else {
        scrollToWorkbench();
      }
    },
    [scrollToWorkbench]
  );

  const handleGenerateTestPhrase = useCallback(() => {
    setActiveTab('recover');
    setInputMode('mnemonic');
    setMnemonicInput(generateTestMnemonic(12));
    setPassphrase('');
    scrollToWorkbench();
  }, [scrollToWorkbench]);

  const handleClearSession = useCallback(() => {
    setMnemonicInput('');
    setPassphrase('');
    setPrivateKeyInput('');
    setRecoveredPublicKey(null);
    setScriptConfig((prev) => ({
      ...prev,
      destination: '',
    }));
    setDeployConfig((prev) => ({
      ...prev,
      programId: '',
      newAuthority: '',
      bufferAddress: '',
    }));
    setClearedNotice(true);
    window.setTimeout(() => setClearedNotice(false), 2000);
  }, []);

  const handleSendToScriptBuilder = useCallback(
    (options: { source: RecoveryInputMode; path: string; pathTemplate: string }) => {
      setScriptConfig((prev) => ({
        ...prev,
        source: options.source,
        derivationPath: options.path,
        pathTemplate: options.pathTemplate,
      }));
      setActiveTab('scripts');
      scrollToWorkbench();
    },
    [scrollToWorkbench]
  );

  const hasSensitiveInput = Boolean(
    mnemonicInput.trim() || passphrase.trim() || privateKeyInput.trim()
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
        {/* Strict 3-Zone Top Bar Contract */}
        <header className="sticky top-0 z-30 bg-[#F8FAFC]/95 backdrop-blur-sm border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
            >
              On3r SolRecovery
            </a>

            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600"
            >
              <button
                type="button"
                onClick={() => handleNavClick('recover')}
                className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer hover:text-slate-900 ${
                  activeTab === 'recover' ? 'text-slate-900 underline underline-offset-8 decoration-[#0F766E] decoration-2' : ''
                }`}
              >
                Recover
              </button>
              <button
                type="button"
                onClick={() => handleNavClick('scripts')}
                className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer hover:text-slate-900 ${
                  activeTab === 'scripts' ? 'text-slate-900 underline underline-offset-8 decoration-[#0F766E] decoration-2' : ''
                }`}
              >
                Scripts
              </button>
              <button
                type="button"
                onClick={() => handleNavClick('deploy')}
                className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer hover:text-slate-900 ${
                  activeTab === 'deploy' ? 'text-slate-900 underline underline-offset-8 decoration-[#0F766E] decoration-2' : ''
                }`}
              >
                Deploy
              </button>
              <button
                type="button"
                onClick={() => handleNavClick('guide', 'derivation-paths')}
                className="transition-colors whitespace-nowrap shrink-0 cursor-pointer hover:text-slate-900"
              >
                Paths
              </button>
              <button
                type="button"
                onClick={() => handleNavClick('guide')}
                className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer hover:text-slate-900 ${
                  activeTab === 'guide' ? 'text-slate-900 underline underline-offset-8 decoration-[#0F766E] decoration-2' : ''
                }`}
              >
                Import Guide
              </button>
            </nav>

            <div className="flex items-center shrink-0">
              <button
                type="button"
                onClick={handleClearSession}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  clearedNotice
                    ? 'bg-[#0F766E] text-white'
                    : hasSensitiveInput
                    ? 'bg-slate-900 text-white hover:bg-slate-800'
                    : 'bg-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                {clearedNotice ? (
                  <>
                    <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Session Cleared</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Clear Session</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </header>

        <main id="top" className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Editorial Hero Band */}
          <section className="pt-10 pb-8 lg:pt-14 lg:pb-10">
            <div className="max-w-3xl space-y-5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>Client-side only</span>
                <span aria-hidden="true">·</span>
                <span>SLIP-0010 Ed25519</span>
                <span aria-hidden="true">·</span>
                <span>BIP39 validated</span>
                <span aria-hidden="true">·</span>
                <span>Zero server requests</span>
              </div>

              <h1
                className="font-display font-bold tracking-tight text-slate-900 leading-[1.08]"
                style={{ fontSize: 'clamp(2.15rem, 4vw, 3.35rem)', textWrap: 'balance' }}
              >
                Solana Wallet Recovery & Key Export Workbench
              </h1>

              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
                Derive addresses locally from a 12 or 24-word seed phrase or private key, export formats for Phantom, Solflare, and Solana CLI, or generate an offline Node.js script to inspect and sweep funds.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('recover');
                    scrollToWorkbench();
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Start Recovery</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleGenerateTestPhrase}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 hover:text-slate-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  <span>Generate Test Phrase</span>
                </button>
              </div>
            </div>
          </section>

          {/* Subtle hairline offline security notice */}
          <div className="mb-8 px-4 py-3 bg-white border border-slate-200 rounded-lg flex items-start gap-3 text-xs sm:text-sm text-slate-600">
            <Shield className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              <strong className="font-medium text-slate-900">Your keys stay in browser memory.</strong>{' '}
              Nothing entered here is sent to any server or saved to browser storage. For real funds, test with a generated phrase first or download the Node.js script to run offline.
            </p>
          </div>

          {/* Workspace mode tabs */}
          <div ref={workbenchRef} className="scroll-mt-20">
            <div className="flex items-center justify-between gap-4 border-b border-slate-200 mb-8 overflow-x-auto">
              <div role="tablist" aria-label="Workbench sections" className="flex items-center gap-6">
                {(
                  [
                    ['recover', 'Recover & Export'],
                    ['scripts', 'Node.js Scripts'],
                    ['deploy', 'Contract Deploy'],
                    ['guide', 'Import Guide & Paths'],
                  ] as [ActiveTab, string][]
                ).map(([tabId, label]) => {
                  const isActive = activeTab === tabId;
                  return (
                    <button
                      key={tabId}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveTab(tabId)}
                      className={`pb-3.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'border-[#0F766E] text-slate-900'
                          : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pb-16">
              <AnimatePresence mode="wait" initial={false}>
                {activeTab === 'recover' && (
                  <motion.div
                    key="recover"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <RecoverWorkbench
                      inputMode={inputMode}
                      onInputModeChange={setInputMode}
                      mnemonicInput={mnemonicInput}
                      onMnemonicInputChange={setMnemonicInput}
                      passphrase={passphrase}
                      onPassphraseChange={setPassphrase}
                      privateKeyInput={privateKeyInput}
                      onPrivateKeyInputChange={setPrivateKeyInput}
                      selectedPreset={selectedPreset}
                      onSelectedPresetChange={setSelectedPreset}
                      pathTemplate={pathTemplate}
                      onPathTemplateChange={setPathTemplate}
                      accountCount={accountCount}
                      onAccountCountChange={setAccountCount}
                      onSendToScriptBuilder={handleSendToScriptBuilder}
                      onRecoveredPublicKeyChange={setRecoveredPublicKey}
                    />
                  </motion.div>
                )}

                {activeTab === 'scripts' && (
                  <motion.div
                    key="scripts"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <ScriptBuilder
                      config={scriptConfig}
                      onConfigChange={setScriptConfig}
                    />
                  </motion.div>
                )}

                {activeTab === 'deploy' && (
                  <motion.div
                    key="deploy"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <ContractDeployTab
                      config={deployConfig}
                      onConfigChange={setDeployConfig}
                      recoveredPublicKey={recoveredPublicKey}
                    />
                  </motion.div>
                )}

                {activeTab === 'guide' && (
                  <motion.div
                    key="guide"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <ImportGuide />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </main>

        <footer className="border-t border-slate-200 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-500">
            <p>On3r SolRecovery · Local cryptographic recovery &amp; contract deployment workbench for Solana.</p>
            <p>Never share your seed phrase or private key with anyone.</p>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}
