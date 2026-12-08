import { route } from "@/lib/api";
import { bootstrap } from "@/lib/bootstrap";

export const GET = route(({ user }) => bootstrap(user));
