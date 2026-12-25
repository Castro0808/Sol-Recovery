'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import {
  DERIVATION_PRESETS,
  type DerivationPresetId,
  type DerivedAccount,
  deriveAccountsFromMnemonic,
  generateTestMnemonic,
  getBip39Suggestions,
  isValidPathTemplate,
  recoverFromPrivateKey,
  truncateMiddle,
  validateMnemonicPhrase,
} from '@/lib/solana-recovery';
import { CopyButton } from './CopyButton';

export type RecoveryInputMode = 'mnemonic' | 'private-key';

interface RecoverWorkbenchProps {
  inputMode: RecoveryInputMode;
  onInputModeChange: (mode: RecoveryInputMode) => void;
  mnemonicInput: string;
  onMnemonicInputChange: (val: string) => void;
  passphrase: string;
  onPassphraseChange: (val: string) => void;
  privateKeyInput: string;
  onPrivateKeyInputChange: (val: string) => void;
  selectedPreset: DerivationPresetId;
  onSelectedPresetChange: (preset: DerivationPresetId) => void;
  pathTemplate: string;
  onPathTemplateChange: (template: string) => void;
  accountCount: number;
  onAccountCountChange: (count: number) => void;
  onSendToScriptBuilder: (options: {
    source: RecoveryInputMode;
    path: string;
    pathTemplate: string;
  }) => void;
  onRecoveredPublicKeyChange?: (publicKey: string | null) => void;
}

const MASKED_DOTS = '••••••••••••••••••••••••••••••••••••••••••••';

function triggerDownloadJson(filename: string, content: string) {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function RecoverWorkbench({
  inputMode,
  onInputModeChange,
  mnemonicInput,
  onMnemonicInputChange,
  passphrase,
  onPassphraseChange,
  privateKeyInput,
  onPrivateKeyInputChange,
  selectedPreset,
  onSelectedPresetChange,
  pathTemplate,
  onPathTemplateChange,
  accountCount,
  onAccountCountChange,
  onSendToScriptBuilder,
  onRecoveredPublicKeyChange,
}: RecoverWorkbenchProps) {
  const [showMnemonic, setShowMnemonic] = useState(true);
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [showPrivateKeyInput, setShowPrivateKeyInput] = useState(false);

  const [revealState, setRevealState] = useState<{
    key: string;
    base58: boolean;
    hex: boolean;
    json: boolean;
  }>({ key: '', base58: false, hex: false, json: false });

  const [derivedAccounts, setDerivedAccounts] = useState<DerivedAccount[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const selectedIndexRef = useRef(0);
  const [detectedFormatLabel, setDetectedFormatLabel] = useState<string | null>(null);
  const [deriveError, setDeriveError] = useState<string | null>(null);
  const [isDeriving, setIsDeriving] = useState(false);

  const selectAccount = useCallback(
    (index: number, accounts: DerivedAccount[]) => {
      selectedIndexRef.current = index;
      setSelectedIndex(index);
      onRecoveredPublicKeyChange?.(accounts[index]?.publicKey ?? null);
    },
    [onRecoveredPublicKeyChange]
  );

  const mnemonicValidation = useMemo(
    () => validateMnemonicPhrase(mnemonicInput),
    [mnemonicInput]
  );

  const pathValidation = useMemo(
    () => isValidPathTemplate(pathTemplate),
    [pathTemplate]
  );

  const activeWordSuggestions = useMemo(() => {
    if (!mnemonicInput || mnemonicInput.endsWith(' ')) return [];
    const parts = mnemonicInput.split(/\s+/);
    const last = parts[parts.length - 1] ?? '';
    if (last.length < 2) return [];
    const matches = getBip39Suggestions(last, 5);
    if (matches.length === 1 && matches[0] === last.toLowerCase()) return [];
    return matches;
  }, [mnemonicInput]);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      setDeriveError(null);

      if (inputMode === 'mnemonic') {
        setDetectedFormatLabel(null);
        if (!mnemonicInput.trim()) {
          setDerivedAccounts([]);
          setSelectedIndex(0);
          onRecoveredPublicKeyChange?.(null);
          return;
        }
        if (!mnemonicValidation.isValid || !pathValidation.valid) {
          setDerivedAccounts([]);
          onRecoveredPublicKeyChange?.(null);
          return;
        }
        setIsDeriving(true);
        try {
          const accounts = await deriveAccountsFromMnemonic(
            mnemonicInput,
            passphrase,
            pathTemplate,
            accountCount
          );
          if (!cancelled) {
            setDerivedAccounts(accounts);
            const nextIdx =
              selectedIndexRef.current < accounts.length ? selectedIndexRef.current : 0;
            selectedIndexRef.current = nextIdx;
            setSelectedIndex(nextIdx);
            onRecoveredPublicKeyChange?.(accounts[nextIdx]?.publicKey ?? null);
          }
        } catch (err) {
          if (!cancelled) {
            setDerivedAccounts([]);
            onRecoveredPublicKeyChange?.(null);
            setDeriveError(err instanceof Error ? err.message : 'Derivation failed.');
          }
        } finally {
          if (!cancelled) setIsDeriving(false);
        }
        return;
      }

      // Private key mode
      if (!privateKeyInput.trim()) {
        setDerivedAccounts([]);
        setDetectedFormatLabel(null);
        onRecoveredPublicKeyChange?.(null);
        return;
      }
      setIsDeriving(true);
      try {
        const result = await recoverFromPrivateKey(privateKeyInput);
        if (!cancelled) {
          setDerivedAccounts([result.account]);
          setSelectedIndex(0);
          setDetectedFormatLabel(result.formatLabel);
          onRecoveredPublicKeyChange?.(result.account.publicKey);
        }
      } catch (err) {
        if (!cancelled) {
          setDerivedAccounts([]);
          setDetectedFormatLabel(null);
          onRecoveredPublicKeyChange?.(null);
          setDeriveError(err instanceof Error ? err.message : 'Could not decode private key.');
        }
      } finally {
        if (!cancelled) setIsDeriving(false);
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [
    inputMode,
    mnemonicInput,
    passphrase,
    privateKeyInput,
    pathTemplate,
    accountCount,
    mnemonicValidation.isValid,
    pathValidation.valid,
    onRecoveredPublicKeyChange,
  ]);

  const activeAccount = derivedAccounts[selectedIndex] ?? null;
  const activeRevealKey = activeAccount ? `${inputMode}:${activeAccount.path}:${activeAccount.publicKey}` : '';
  const revealedBase58 = revealState.key === activeRevealKey && revealState.base58;
  const revealedHex = revealState.key === activeRevealKey && revealState.hex;
  const revealedJson = revealState.key === activeRevealKey && revealState.json;

  const toggleReveal = useCallback(
    (field: 'base58' | 'hex' | 'json') => {
      setRevealState((prev) => {
        const base =
          prev.key === activeRevealKey
            ? prev
            : { key: activeRevealKey, base58: false, hex: false, json: false };
        return { ...base, [field]: !base[field] };
      });
    },
    [activeRevealKey]
  );

  const handleSelectPreset = useCallback(
    (presetId: DerivationPresetId) => {
      onSelectedPresetChange(presetId);
      const found = DERIVATION_PRESETS.find((p) => p.id === presetId);
      if (found) {
        onPathTemplateChange(found.template);
      }
    },
    [onSelectedPresetChange, onPathTemplateChange]
  );

  const handleGenerateTest = useCallback(
    (words: 12 | 24) => {
      onInputModeChange('mnemonic');
      onMnemonicInputChange(generateTestMnemonic(words));
      onPassphraseChange('');
      setShowMnemonic(true);
    },
    [onInputModeChange, onMnemonicInputChange, onPassphraseChange]
  );

  const handleApplySuggestion = useCallback(
    (word: string) => {
      const trimmedEnd = mnemonicInput.replace(/\S+$/, '');
      onMnemonicInputChange(`${trimmedEnd}${word} `);
    },
    [mnemonicInput, onMnemonicInputChange]
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left column: Input & Derivation controls */}
      <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-lg font-semibold tracking-tight text-slate-900">
              Recovery Input
            </h2>
            <span className="text-xs text-slate-500">Client memory only</span>
          </div>

          {/* Segmented mode control */}
          <div
            role="tablist"
            aria-label="Recovery input format"
            className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={inputMode === 'mnemonic'}
              onClick={() => onInputModeChange('mnemonic')}
              className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                inputMode === 'mnemonic'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Seed Phrase (BIP39)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inputMode === 'private-key'}
              onClick={() => onInputModeChange('private-key')}
              className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                inputMode === 'private-key'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Private Key
            </button>
          </div>
        </div>

        {inputMode === 'mnemonic' ? (
          <div className="space-y-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="mnemonic-input"
                  className="text-xs font-medium text-slate-700"
                >
                  12 or 24-word mnemonic phrase
                </label>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    {mnemonicValidation.wordCount} words
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowMnemonic((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {showMnemonic ? (
                      <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{showMnemonic ? 'Mask' : 'Reveal'}</span>
                  </button>
                </div>
              </div>

              <textarea
                id="mnemonic-input"
                rows={4}
                spellCheck={false}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                value={mnemonicInput}
                onChange={(e) => onMnemonicInputChange(e.target.value)}
                placeholder="Enter your 12 or 24 BIP39 recovery words separated by spaces..."
                className={`w-full px-3.5 py-3 text-sm font-mono leading-relaxed bg-slate-50 border rounded-lg text-slate-900 placeholder:text-slate-400 resize-y focus:outline-none focus:bg-white focus:ring-2 transition-colors ${
                  !showMnemonic && mnemonicInput ? 'tracking-wider blur-[4px] focus:blur-none' : ''
                } ${
                  mnemonicValidation.error
                    ? 'border-red-300 focus:border-red-400 focus:ring-red-100'
                    : mnemonicValidation.isValid
                    ? 'border-teal-300 focus:border-[#0F766E] focus:ring-[#0F766E]/15'
                    : 'border-slate-200 focus:border-[#0F766E] focus:ring-[#0F766E]/15'
                }`}
              />

              {/* Word suggestions when typing */}
              {activeWordSuggestions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <span className="text-xs text-slate-500 mr-1">Suggestions:</span>
                  {activeWordSuggestions.map((word) => (
                    <button
                      key={word}
                      type="button"
                      onClick={() => handleApplySuggestion(word)}
                      className="px-2 py-0.5 text-xs font-mono text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors cursor-pointer"
                    >
                      {word}
                    </button>
                  ))}
                </div>
              )}

              {/* Validation feedback */}
              {mnemonicValidation.error ? (
                <p className="flex items-start gap-2 text-xs text-red-700 pt-1">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{mnemonicValidation.error}</span>
                </p>
              ) : mnemonicValidation.isValid ? (
                <p className="flex items-center gap-1.5 text-xs text-[#0F766E] pt-1">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    Valid {mnemonicValidation.wordCount}-word BIP39 checksum
                  </span>
                </p>
              ) : null}

              {/* Test phrase generators */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-xs text-slate-500">Test safely with random keys:</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleGenerateTest(12)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#0F766E] hover:bg-[#F0FDFA] rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>12-word test</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGenerateTest(24)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>24-word test</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Optional passphrase */}
            <div className="space-y-2 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="passphrase-input"
                  className="text-xs font-medium text-slate-700"
                >
                  Optional BIP39 passphrase
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassphrase((v) => !v)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  {showPassphrase ? 'Hide' : 'Show'}
                </button>
              </div>
              <input
                id="passphrase-input"
                type={showPassphrase ? 'text' : 'password'}
                value={passphrase}
                onChange={(e) => onPassphraseChange(e.target.value)}
                placeholder="Leave blank if your wallet did not use one"
                autoComplete="off"
                className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
              />
            </div>

            {/* Derivation path controls */}
            <div className="space-y-3 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="derivation-preset"
                  className="text-xs font-medium text-slate-700"
                >
                  Derivation path
                </label>
                <span className="text-xs text-slate-500">SLIP-0010 Ed25519</span>
              </div>

              <div className="grid grid-cols-1 gap-1.5">
                {DERIVATION_PRESETS.map((preset) => {
                  const isActive = selectedPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset.id)}
                      className={`flex items-center justify-between gap-3 px-3 py-2 text-left rounded-lg border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#F0FDFA] border-[#99F6E4] text-slate-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="text-xs font-medium truncate">{preset.label}</span>
                      <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                        {preset.template}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="custom-path-input"
                    className="text-xs text-slate-600"
                  >
                    Custom path template (use <code className="font-mono text-slate-800">{'{i}'}</code> for index)
                  </label>
                </div>
                <input
                  id="custom-path-input"
                  type="text"
                  value={pathTemplate}
                  onChange={(e) => {
                    onSelectedPresetChange('custom');
                    onPathTemplateChange(e.target.value);
                  }}
                  spellCheck={false}
                  className={`w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-slate-50 border rounded-lg text-slate-900 focus:outline-none focus:bg-white focus:ring-2 ${
                    pathValidation.valid
                      ? 'border-slate-200 focus:border-[#0F766E] focus:ring-[#0F766E]/15'
                      : 'border-red-300 focus:border-red-400 focus:ring-red-100'
                  }`}
                />
                {pathValidation.error && (
                  <p className="text-xs text-red-700">{pathValidation.error}</p>
                )}
              </div>

              {/* Account count */}
              {pathValidation.supportsIndex && (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-xs text-slate-600">Accounts to derive</span>
                  <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                    {[1, 5, 10, 20].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => onAccountCountChange(num)}
                        className={`px-2.5 py-1 text-xs font-mono tabular-nums font-medium rounded transition-colors cursor-pointer ${
                          accountCount === num
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="private-key-input"
                  className="text-xs font-medium text-slate-700"
                >
                  Base58, Hex, or Solana CLI JSON array
                </label>
                <button
                  type="button"
                  onClick={() => setShowPrivateKeyInput((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                >
                  {showPrivateKeyInput ? (
                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{showPrivateKeyInput ? 'Mask' : 'Reveal'}</span>
                </button>
              </div>
              <textarea
                id="private-key-input"
                rows={4}
                spellCheck={false}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                value={privateKeyInput}
                onChange={(e) => onPrivateKeyInputChange(e.target.value)}
                placeholder="Paste a Phantom/Solflare Base58 key, 64-byte Hex key, or [12,34,...] id.json array..."
                className={`w-full px-3.5 py-3 text-sm font-mono leading-relaxed bg-slate-50 border rounded-lg text-slate-900 placeholder:text-slate-400 resize-y focus:outline-none focus:bg-white focus:ring-2 transition-colors ${
                  !showPrivateKeyInput && privateKeyInput ? 'blur-[4px] focus:blur-none' : ''
                } ${
                  deriveError
                    ? 'border-red-300 focus:border-red-400 focus:ring-red-100'
                    : detectedFormatLabel
                    ? 'border-teal-300 focus:border-[#0F766E] focus:ring-[#0F766E]/15'
                    : 'border-slate-200 focus:border-[#0F766E] focus:ring-[#0F766E]/15'
                }`}
              />
              {deriveError ? (
                <p className="flex items-start gap-2 text-xs text-red-700 pt-1">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{deriveError}</span>
                </p>
              ) : detectedFormatLabel ? (
                <p className="flex items-center gap-1.5 text-xs text-[#0F766E] pt-1">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Detected: {detectedFormatLabel}</span>
                </p>
              ) : (
                <p className="text-xs text-slate-500 pt-1 leading-relaxed">
                  Automatically detects Phantom/Solflare Base58 keys (64 bytes), 32-byte raw seeds,
                  hex strings, and Solana CLI <code className="font-mono">id.json</code> byte arrays.
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Right column: Derived accounts table & selected key export */}
      <section className="lg:col-span-7 space-y-6">
        {!activeAccount ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
            <div className="w-11 h-11 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
              <KeyRound className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h3 className="font-display text-base font-semibold text-slate-900">
                {isDeriving ? 'Deriving Solana keypairs…' : 'Ready to derive keypairs'}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {inputMode === 'mnemonic'
                  ? 'Enter a valid 12 or 24-word BIP39 mnemonic on the left to inspect derived public addresses and export Phantom, Solflare, or Solana CLI formats.'
                  : 'Paste a Base58 private key, hex secret, or id.json byte array to convert it across wallet import formats.'}
              </p>
            </div>
            {inputMode === 'mnemonic' && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => handleGenerateTest(12)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  <span>Generate Test Phrase</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Export Inspector for selected account */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono tabular-nums">{activeAccount.path}</span>
                    {inputMode === 'mnemonic' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Account #{activeAccount.index}</span>
                      </>
                    )}
                  </div>
                  <h2 className="font-display text-lg font-semibold tracking-tight text-slate-900">
                    Recovered Keypair Export
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onSendToScriptBuilder({
                      source: inputMode,
                      path: inputMode === 'mnemonic' ? activeAccount.path : "m/44'/501'/0'/0'",
                      pathTemplate,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F766E] bg-[#F0FDFA] hover:bg-[#CCFBF1] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Use in Script Builder</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="divide-y divide-slate-100">
                {/* Public Key */}
                <div className="py-4 first:pt-0 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-slate-700">Public Key (Address)</p>
                      <p className="text-xs text-slate-500">Safe to share and check on explorers</p>
                    </div>
                    <CopyButton value={activeAccount.publicKey} label="Copy Address" />
                  </div>
                  <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg font-mono text-sm text-slate-900 break-all tabular-nums select-all">
                    {activeAccount.publicKey}
                  </div>
                </div>

                {/* Base58 Private Key (Phantom & Solflare) */}
                <div className="py-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-slate-700">
                        Private Key (Base58)
                      </p>
                      <p className="text-xs text-slate-500">
                        Paste directly into Phantom or Solflare Import Private Key
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleReveal('base58')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {revealedBase58 ? (
                          <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{revealedBase58 ? 'Hide' : 'Reveal'}</span>
                      </button>
                      <CopyButton value={activeAccount.secretKeyBase58} label="Copy Base58" />
                    </div>
                  </div>
                  <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg font-mono text-xs sm:text-sm text-slate-800 break-all tabular-nums">
                    {revealedBase58 ? activeAccount.secretKeyBase58 : MASKED_DOTS}
                  </div>
                </div>

                {/* Hex Secret Key */}
                <div className="py-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-slate-700">
                        Secret Key (Hex, 64 bytes)
                      </p>
                      <p className="text-xs text-slate-500">
                        Matches <code className="font-mono">Buffer.from(secretKey).toString(&apos;hex&apos;)</code>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleReveal('hex')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {revealedHex ? (
                          <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{revealedHex ? 'Hide' : 'Reveal'}</span>
                      </button>
                      <CopyButton value={activeAccount.secretKeyHex} label="Copy Hex" />
                    </div>
                  </div>
                  <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg font-mono text-xs text-slate-800 break-all tabular-nums">
                    {revealedHex ? activeAccount.secretKeyHex : MASKED_DOTS}
                  </div>
                </div>

                {/* Solana CLI JSON Keypair */}
                <div className="py-4 last:pb-0 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-slate-700">
                        Solana CLI Keypair (JSON Array)
                      </p>
                      <p className="text-xs text-slate-500">
                        64-byte integer array compatible with <code className="font-mono">~/.config/solana/id.json</code>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleReveal('json')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {revealedJson ? (
                          <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{revealedJson ? 'Hide' : 'Reveal'}</span>
                      </button>
                      <CopyButton value={activeAccount.secretKeyJson} label="Copy JSON" />
                      <button
                        type="button"
                        onClick={() =>
                          triggerDownloadJson(
                            `solana-${activeAccount.publicKey.slice(0, 8)}.json`,
                            activeAccount.secretKeyJson
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Download</span>
                      </button>
                    </div>
                  </div>
                  <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg font-mono text-xs text-slate-800 break-all max-h-28 overflow-y-auto scrollbar-subtle tabular-nums">
                    {revealedJson ? activeAccount.secretKeyJson : MASKED_DOTS}
                  </div>
                </div>
              </div>
            </div>

            {/* Derived accounts table (when multiple accounts derived) */}
            {inputMode === 'mnemonic' && derivedAccounts.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-6 py-4 flex items-center justify-between gap-4 border-b border-slate-100">
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    Derived Accounts
                  </h3>
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    {derivedAccounts.length} {derivedAccounts.length === 1 ? 'address' : 'addresses'}
                  </span>
                </div>
                <div className="overflow-x-auto scrollbar-subtle">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                        <th className="py-2.5 pl-6 pr-3 w-12">#</th>
                        <th className="py-2.5 px-3">Derivation Path</th>
                        <th className="py-2.5 px-3">Public Key</th>
                        <th className="py-2.5 pl-3 pr-6 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {derivedAccounts.map((acc) => {
                        const isSelected = acc.index === selectedIndex;
                        return (
                          <tr
                            key={acc.path}
                            onClick={() => selectAccount(acc.index, derivedAccounts)}
                            className={`transition-colors cursor-pointer ${
                              isSelected ? 'bg-[#F0FDFA]' : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="py-3 pl-6 pr-3 font-mono tabular-nums text-slate-500">
                              {acc.index}
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                              {acc.path}
                            </td>
                            <td className="py-3 px-3 font-mono tabular-nums text-slate-900 whitespace-nowrap">
                              <span className="hidden sm:inline">{truncateMiddle(acc.publicKey, 10, 8)}</span>
                              <span className="sm:hidden">{truncateMiddle(acc.publicKey, 6, 6)}</span>
                            </td>
                            <td
                              className="py-2 pl-3 pr-6 text-right whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setSelectedIndex(acc.index)}
                                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                                    isSelected
                                      ? 'text-[#0F766E]'
                                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                                  }`}
                                >
                                  {isSelected ? 'Selected' : 'Inspect'}
                                </button>
                                <CopyButton
                                  value={acc.publicKey}
                                  label="Copy"
                                  variant="subtle"
                                />
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
