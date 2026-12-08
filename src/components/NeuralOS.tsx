"use client";
import dynamic from "next/dynamic";
import { useEffect } from "react";
import { useStore } from "@/store";
import { Assistant } from "./ui/Assistant";
import { Labels } from "./ui/Labels";
import { Panel } from "./ui/Panel";
import { RightRail } from "./ui/RightRail";
import { Sidebar } from "./ui/Sidebar";
import { BootOverlay, Hint, Toast, TopBar } from "./ui/TopBar";

const Scene = dynamic(() => import("@/components/brain/Scene"), { ssr: false });

export default function NeuralOS() {
  const loadBoot = useStore((s) => s.loadBoot);
  const needsLogin = useStore((s) => s.needsLogin);
  const focusMode = useStore((s) => Boolean(s.boot?.preferences.focusMode));

  useEffect(() => {
    void loadBoot();
  }, [loadBoot]);

  useEffect(() => {
    if (needsLogin) window.location.replace("/login");
  }, [needsLogin]);

  return (
    <main className="fixed inset-0 overflow-hidden bg-[#030308]" data-focus={focusMode || undefined}>
      <div className="absolute inset-0">
        <Scene />
      </div>
      <Labels />
      <TopBar />
      <Sidebar />
      <RightRail />
      <Panel />
      <Hint />
      <Assistant />
      <Toast />
      <BootOverlay />
    </main>
  );
}
