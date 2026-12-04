"use client";

import {
  address,
  createKeyPairSignerFromPrivateKeyBytes,
  partiallySignTransaction,
  type Address,
  type KeyPairSigner,
} from "@solana/kit";
import { useSignTransaction } from "@solana/react";
import { decodeTransaction, encodeTransaction } from "@solpred/sdk";
import { burnerSecretKey } from "@/lib/burner-key";
import {
  uiWalletAccountBelongsToUiWallet,
  uiWalletAccountsAreSame,
  useConnect,
  useWallets,
  type UiWallet,
  type UiWalletAccount,
} from "@wallet-standard/react";
import {
  Component,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useLayoutEffect,
  type RefObject,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { SignFn } from "@/lib/api";

const BURNER_KEY = "solpred:burner:v1";
const MODE_KEY = "solpred:wallet-mode";
const STANDARD_KEY = "solpred:standard-wallet";
const RECONNECT_TIMEOUT_MS = 5_000;
export const SOLANA_CHAIN = (process.env.NEXT_PUBLIC_SOLANA_CHAIN ?? "solana:devnet") as `solana:${string}`;
const NETWORK = SOLANA_CHAIN.slice("solana:".length);
export const NETWORK_LABEL = NETWORK.charAt(0).toUpperCase() + NETWORK.slice(1);

export type AppWallet = {
  kind: "burner" | "standard";
  address: Address;
  label: string;
  sign: SignFn;
};

type Ctx = {
  wallet: AppWallet | null;
  ready: boolean;
  reconnecting: boolean;
  issue: string | null;
  selectBurner: () => Promise<void>;
  connectStandard: (wallet: UiWallet, account: UiWalletAccount) => void;
  disconnect: () => void;
  clearIssue: () => void;
  exportBurner: () => Promise<string | null>;
  burnerPersists: boolean;
};

type StoredStandard = { name: string; address: string };

const WalletContext = createContext<Ctx | null>(null);

export function useWallet(): Ctx {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet outside WalletProvider");
  return ctx;
}

const storage = {
  available(): boolean {
    try {
      window.localStorage.setItem("solpred:probe", "1");
      window.localStorage.removeItem("solpred:probe");
      return true;
    } catch {
      return false;
    }
  },
  get(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      return;
    }
  },
  remove(key: string): void {
    try {
      window.localStorage.removeItem(key);
    } catch {
      return;
    }
  },
};

function b64encode(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function b64decode(s: string): Uint8Array {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

let sessionSeed: Uint8Array | null = null;

function loadOrCreateSeed(): Uint8Array {
  const stored = storage.get(BURNER_KEY);
  if (stored) return b64decode(stored);
  sessionSeed ??= crypto.getRandomValues(new Uint8Array(32));
  storage.set(BURNER_KEY, b64encode(sessionSeed));
  return sessionSeed;
}

async function burnerWallet(): Promise<AppWallet> {
  const signer: KeyPairSigner = await createKeyPairSignerFromPrivateKeyBytes(loadOrCreateSeed());
  return {
    kind: "burner",
    address: signer.address,
    label: "Burner wallet",
    sign: async (b64) => {
      const signed = await partiallySignTransaction([signer.keyPair], decodeTransaction(b64));
      return encodeTransaction(signed);
    },
  };
}

function readStoredStandard(): StoredStandard | null {
  const raw = storage.get(STANDARD_KEY);
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<StoredStandard>;
    return typeof v.name === "string" && typeof v.address === "string" ? { name: v.name, address: v.address } : null;
  } catch {
    return null;
  }
}

export const SUGGESTED_WALLETS = [
  { name: "Solflare", url: "https://solflare.com/download", network: "In Solflare, open Settings, then Network, and pick Devnet." },
  { name: "Phantom", url: "https://phantom.com/download", network: "In Phantom, open Settings, then Developer settings, turn on Testnet mode and pick Solana Devnet." },
] as const;

export function networkSteps(walletName: string): string {
  return SUGGESTED_WALLETS.find((w) => w.name === walletName)?.network ?? `Switch it to ${NETWORK_LABEL} in the wallet's network settings.`;
}

export function walletIssue(wallet: UiWallet, account: UiWalletAccount): string | null {
  if (!account.chains.includes(SOLANA_CHAIN)) {
    return `${wallet.name} is not on Solana ${NETWORK_LABEL}. ${networkSteps(wallet.name)} Then connect again.`;
  }
  if (!account.features.includes("solana:signTransaction")) {
    return `${wallet.name} cannot sign Solana transactions with this account.`;
  }
  return null;
}

function StandardSigner({ account, signer }: {
  account: UiWalletAccount;
  signer: RefObject<SignFn | null>;
}) {
  const signTransaction = useSignTransaction(account, SOLANA_CHAIN);
  useLayoutEffect(() => {
    signer.current = async (b64) => {
      const { signedTransaction } = await signTransaction({ transaction: b64decode(b64) });
      return b64encode(new Uint8Array(signedTransaction));
    };
    return () => { signer.current = null; };
  }, [signer, signTransaction]);
  return null;
}

class SignerBoundary extends Component<{ onError: (error: unknown) => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    this.props.onError(error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function Reconnect({
  stored,
  onAccount,
  onDone,
}: {
  stored: StoredStandard;
  onAccount: (wallet: UiWallet, account: UiWalletAccount) => void;
  onDone: () => void;
}) {
  const wallets = useWallets();
  const wallet = wallets.find((w) => w.name === stored.name);
  useEffect(() => {
    const timer = setTimeout(onDone, RECONNECT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [onDone]);

  return wallet?.features.includes("standard:connect")
    ? <RestoreAccount wallet={wallet} stored={stored} onAccount={onAccount} onDone={onDone} />
    : null;
}

function RestoreAccount({ wallet, stored, onAccount, onDone }: {
  wallet: UiWallet;
  stored: StoredStandard;
  onAccount: (wallet: UiWallet, account: UiWalletAccount) => void;
  onDone: () => void;
}) {
  const [, connect] = useConnect(wallet);
  const pending = useRef<ReturnType<typeof connect> | null>(null);
  useEffect(() => {
    const account = wallet.accounts.find((a) => a.address === stored.address);
    if (account) {
      onAccount(wallet, account);
      return;
    }
    let active = true;
    pending.current ??= connect({ silent: true });
    void pending.current.then((accounts) => {
      if (!active) return;
      const match = accounts.find((a) => a.address === stored.address);
      if (match) onAccount(wallet, match);
      else onDone();
    }, () => { if (active) onDone(); });
    return () => { active = false; };
  }, [wallet, stored.address, connect, onAccount, onDone]);
  return null;
}

type Connected = { wallet: UiWallet; account: UiWalletAccount };

export function liveAccount(wallets: readonly UiWallet[], current: Connected): Connected | null | undefined {
  const wallet =
    wallets.find((w) => uiWalletAccountBelongsToUiWallet(current.account, w)) ?? wallets.find((w) => w.name === current.wallet.name);
  if (!wallet) return null;
  const same = wallet.accounts.find((a) => uiWalletAccountsAreSame(a, current.account));
  if (same) return same === current.account && wallet === current.wallet ? undefined : { wallet, account: same };
  const first = wallet.accounts[0];
  return first ? { wallet, account: first } : null;
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [burner, setBurner] = useState<AppWallet | null>(null);
  const [standard, setStandard] = useState<{ wallet: UiWallet; account: UiWalletAccount } | null>(null);
  const signer = useMemo(() => ({ current: null as SignFn | null }), [standard]);
  const [pending, setPending] = useState<StoredStandard | null>(null);
  const [issue, setIssue] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const restored = useRef(false);

  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const mode = storage.get(MODE_KEY);
    if (mode === "burner") {
      void burnerWallet().then(
        (w) => {
          setBurner(w);
          setReady(true);
        },
        () => setReady(true),
      );
      return;
    }
    if (mode === "standard") setPending(readStoredStandard());
    setReady(true);
  }, []);

  const selectBurner = useCallback(async () => {
    const w = await burnerWallet();
    storage.set(MODE_KEY, "burner");
    storage.remove(STANDARD_KEY);
    setPending(null);
    setStandard(null);
    setIssue(null);
    setBurner(w);
  }, []);

  const connectStandard = useCallback((wallet: UiWallet, account: UiWalletAccount) => {
    setPending(null);
    setBurner(null);
    const problem = walletIssue(wallet, account);
    setIssue(problem);
    if (problem) {
      setStandard(null);
      return;
    }
    storage.set(MODE_KEY, "standard");
    storage.set(STANDARD_KEY, JSON.stringify({ name: wallet.name, address: account.address }));
    setStandard({ wallet, account });
  }, []);

  const wallets = useWallets();
  const live = useMemo(() => (standard ? liveAccount(wallets, standard) : undefined), [wallets, standard]);
  useEffect(() => {
    if (!standard) return;
    const next = live;
    if (next === undefined) return;
    if (next === null) {
      storage.remove(MODE_KEY);
      storage.remove(STANDARD_KEY);
      setStandard(null);
      setIssue(`${standard.wallet.name} disconnected this site. Connect again to keep trading.`);
      return;
    }
    connectStandard(next.wallet, next.account);
  }, [live, standard, connectStandard]);

  const disconnect = useCallback(() => {
    storage.remove(MODE_KEY);
    storage.remove(STANDARD_KEY);
    setPending(null);
    setBurner(null);
    setStandard(null);
    setIssue(null);
  }, []);

  const onSignerError = useCallback((error: unknown) => {
    setStandard(null);
    setIssue(`Could not use the wallet: ${error instanceof Error ? error.message : String(error)}`);
  }, []);

  const stopReconnect = useCallback(() => setPending(null), []);
  const clearIssue = useCallback(() => setIssue(null), []);
  const exportBurner = useCallback(async () => {
    const stored = storage.get(BURNER_KEY);
    const seed = stored ? b64decode(stored) : sessionSeed;
    return seed ? burnerSecretKey(seed) : null;
  }, []);
  const [burnerPersists, setBurnerPersists] = useState(true);
  useEffect(() => setBurnerPersists(storage.available()), []);
  const wallet = useMemo<AppWallet | null>(() => {
    if (!standard) return burner;
    return {
      kind: "standard",
      address: address(standard.account.address),
      label: standard.wallet.name,
      sign: (b64) => {
        if (!signer.current) throw new Error("Wallet disconnected");
        return signer.current(b64);
      },
    };
  }, [burner, standard, signer]);

  const reconnecting = pending !== null && !standard && !burner;

  const value = useMemo(
    () => ({ wallet, ready, reconnecting, issue, selectBurner, connectStandard, disconnect, clearIssue, exportBurner, burnerPersists }),
    [wallet, ready, reconnecting, issue, selectBurner, connectStandard, disconnect, clearIssue, exportBurner, burnerPersists],
  );

  return (
    <WalletContext.Provider value={value}>
      {reconnecting && pending && <Reconnect stored={pending} onAccount={connectStandard} onDone={stopReconnect} />}
      {standard && live === undefined && (
        <SignerBoundary key={standard.account.address} onError={onSignerError}>
          <StandardSigner account={standard.account} signer={signer} />
        </SignerBoundary>
      )}
      {children}
    </WalletContext.Provider>
  );
}
