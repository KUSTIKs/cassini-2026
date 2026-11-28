import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";

/** Signed-in users land on the incidents they are authorized to view. */
const Home = async () => {
  await getCurrentUser();
  redirect("/incidents");
};
export default Home;
