import AuthPanel from "./panel";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <AuthPanel nextPath={next ?? "/"} />;
}
