import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <Logo />
          <h1 className="mt-4 text-lg font-semibold text-ink-900">Sign in to Audit Writer</h1>
          <p className="mt-1 text-sm text-ink-500">Fluxverge prospecting intelligence</p>
        </div>
        <div className="card p-6">
          <LoginForm next={next} />
        </div>
      </div>
    </main>
  );
}

function Logo() {
  return (
    <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-ink-900 text-sm font-bold text-white">F</div>
  );
}
