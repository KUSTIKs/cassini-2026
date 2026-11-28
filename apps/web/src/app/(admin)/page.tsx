import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import { isResponseOnly } from "@/lib/roles";

/** Coordinators land on the incidents they may view; response teams on their task queue. */
const Home = async () => {
  const me = await getCurrentUser();
  redirect(me.ok && isResponseOnly(me.data.user) ? "/crew" : "/incidents");
};
export default Home;
