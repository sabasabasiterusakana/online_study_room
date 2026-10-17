import AuthPanel from "./panel";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; deleted?: string; error?: string }> }) {
  const { next, deleted, error } = await searchParams;
  return <AuthPanel nextPath={next ?? "/"} accountDeleted={deleted === "1"} authError={error} />;
}
