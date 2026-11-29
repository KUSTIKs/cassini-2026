import type { UserSummary } from "@firstreach/contracts";
import { AlertIcon, BoltIcon, MapIcon, TownIcon } from "@/components/ui/icons";
import { isOfficerOnly, isResponseOnly, officerMunicipalities } from "@/lib/roles";
import { NotificationCenter } from "@/features/notifications/NotificationCenter";
import { NavLink } from "./NavLink";
import styles from "./Sidebar.module.css";
import { UserMenu } from "./UserMenu";

const navLabel = (user: UserSummary | null) => {
  if (!user || !isOfficerOnly(user)) return "Municipalities";
  return officerMunicipalities(user).length === 1 ? "My municipality" : "My municipalities";
};

export const Sidebar = ({ user }: { user: UserSummary | null }) => (
  <aside className={styles.sidebar} data-print="hide">
    <div className={styles.brand}>
      <span className={styles.mark} aria-hidden>F</span>
      FirstReach
      {user && <NotificationCenter userId={user.id} />}
    </div>
    <nav aria-label="Main" className={styles.nav}>
      {user && isResponseOnly(user) ? (
        <>
          <NavLink href="/incidents" icon={<AlertIcon />}>Incidents</NavLink>
          <NavLink href="/crew" icon={<MapIcon />}>Tasks</NavLink>
          <NavLink href="/organisations" icon={<BoltIcon />}>Teams and bases</NavLink>
        </>
      ) : (
        <>
          <NavLink href="/incidents" activePaths={["/alerts"]} icon={<AlertIcon />}>Incidents</NavLink>
          <NavLink href="/municipalities" icon={<TownIcon />}>{navLabel(user)}</NavLink>
          {!(user && isOfficerOnly(user)) && <NavLink href="/crew" icon={<MapIcon />}>Response tasks</NavLink>}
          <NavLink href="/organisations" icon={<BoltIcon />}>Teams and bases</NavLink>
        </>
      )}
    </nav>
    <div className={styles.bottom}>
      {user && <UserMenu user={user} />}
      <p className={styles.footnote}>Demo · people in registers are fictional</p>
    </div>
  </aside>
);
