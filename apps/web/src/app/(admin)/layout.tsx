import type { ReactNode } from "react";
import { ReplayBar } from "@/features/replay/ReplayBar";
import { api } from "@/lib/api-client";
import { Sidebar } from "@/components/shell/Sidebar";
import { getCurrentUser } from "@/lib/current-user";
import styles from "./layout.module.css";

/** Every page in here needs a session; getCurrentUser sends anyone without one to /sign-in. */
const AdminLayout = async ({ children }: { children: ReactNode }) => {
  const me = await getCurrentUser();
  const replay = me.ok ? await api.replay() : null;
  return (
    <div className={styles.shell}>
      <Sidebar user={me.ok ? me.data.user : null} />
      <main className={styles.main}>
        {replay?.ok && replay.data.enabled && <ReplayBar state={replay.data} />}
        {children}
      </main>
    </div>
  );
};

export default AdminLayout;
