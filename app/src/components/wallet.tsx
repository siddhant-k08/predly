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
import type { UiWallet, UiWalletAccount } from "@wallet-standard/react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SignFn } from "@/lib/api";

const BURNER_KEY = "solpred:burner:v1";
const MODE_KEY = "solpred:wallet-mode";
export const SOLANA_CHAIN = (process.env.NEXT_PUBLIC_SOLANA_CHAIN ?? "solana:devnet") as `solana:${string}`;

export type AppWallet = {
  kind: "burner" | "standard";
  address: Address;
  label: string;
  sign: SignFn;
};

type Ctx = {
  wallet: AppWallet | null;
  ready: boolean;
  selectBurner: () => Promise<void>;
  connectStandard: (wallet: UiWallet, account: UiWalletAccount) => void;
  disconnect: () => void;
  exportBurner: () => string | null;
};

const WalletContext = createContext<Ctx | null>(null);

export function useWallet(): Ctx {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet outside WalletProvider");
  return ctx;
}

function b64encode(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function b64decode(s: string): Uint8Array {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

function loadOrCreateSeed(): Uint8Array {
  const stored = localStorage.getItem(BURNER_KEY);
  if (stored) return b64decode(stored);
  const seed = crypto.getRandomValues(new Uint8Array(32));
  localStorage.setItem(BURNER_KEY, b64encode(seed));
  return seed;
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

function StandardSigner({
  account,
  onSign,
}: {
  account: UiWalletAccount;
  onSign: (fn: SignFn) => void;
}) {
  const signTransaction = useSignTransaction(account, SOLANA_CHAIN);
  useEffect(() => {
    onSign(async (b64) => {
      const { signedTransaction } = await signTransaction({ transaction: b64decode(b64) });
      return b64encode(new Uint8Array(signedTransaction));
    });
  }, [signTransaction, onSign]);
  return null;
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [burner, setBurner] = useState<AppWallet | null>(null);
  const [standard, setStandard] = useState<{ wallet: UiWallet; account: UiWalletAccount } | null>(null);
  const [standardSign, setStandardSign] = useState<SignFn | null>(null);
  const [ready, setReady] = useState(false);
  const restored = useRef(false);

  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    if (localStorage.getItem(MODE_KEY) === "burner") {
      void burnerWallet().then((w) => {
        setBurner(w);
        setReady(true);
      });
    } else {
      setReady(true);
    }
  }, []);

  const selectBurner = useCallback(async () => {
    const w = await burnerWallet();
    localStorage.setItem(MODE_KEY, "burner");
    setStandard(null);
    setStandardSign(null);
    setBurner(w);
  }, []);

  const connectStandard = useCallback((wallet: UiWallet, account: UiWalletAccount) => {
    localStorage.removeItem(MODE_KEY);
    setBurner(null);
    setStandard({ wallet, account });
  }, []);

  const disconnect = useCallback(() => {
    localStorage.removeItem(MODE_KEY);
    setBurner(null);
    setStandard(null);
    setStandardSign(null);
  }, []);

  const exportBurner = useCallback(() => localStorage.getItem(BURNER_KEY), []);
  const onSign = useCallback((fn: SignFn) => setStandardSign(() => fn), []);

  const wallet: AppWallet | null = useMemo(() => {
    if (burner) return burner;
    if (standard && standardSign) {
      return {
        kind: "standard",
        address: address(standard.account.address),
        label: standard.wallet.name,
        sign: standardSign,
      };
    }
    return null;
  }, [burner, standard, standardSign]);

  const value = useMemo(
    () => ({ wallet, ready, selectBurner, connectStandard, disconnect, exportBurner }),
    [wallet, ready, selectBurner, connectStandard, disconnect, exportBurner],
  );

  return (
    <WalletContext.Provider value={value}>
      {standard && <StandardSigner account={standard.account} onSign={onSign} />}
      {children}
    </WalletContext.Provider>
  );
}
