import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  confirmSignIn,
  confirmSignUp,
  getCurrentUser,
  signIn,
  signOut,
  signUp,
} from "aws-amplify/auth";
import {
  deleteDocument,
  listDocuments,
  uploadDocument,
  type StudyDocument,
} from "./api";

type AuthStep = "signed-out" | "confirm-sign-up" | "confirm-sign-in" | "signed-in";

export function App() {
  const [authStep, setAuthStep] = useState<AuthStep>("signed-out");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [documents, setDocuments] = useState<StudyDocument[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Sign in without a password.");

  const refresh = useCallback(async () => {
    setDocuments(await listDocuments());
  }, []);

  useEffect(() => {
    getCurrentUser()
      .then(() => {
        setAuthStep("signed-in");
        return refresh();
      })
      .catch(() => setAuthStep("signed-out"));
  }, [refresh]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  function handleSignUp(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      await signUp({ username: email, options: { userAttributes: { email } } });
      setCode("");
      setAuthStep("confirm-sign-up");
      setMessage("Enter the account confirmation code sent to your email.");
    });
  }

  function handleStartSignIn(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const result = await signIn({
        username: email,
        options: { authFlowType: "USER_AUTH", preferredChallenge: "EMAIL_OTP" },
      });
      if (result.nextStep.signInStep !== "CONFIRM_SIGN_IN_WITH_EMAIL_CODE") {
        throw new Error(`Unexpected sign-in step: ${result.nextStep.signInStep}`);
      }
      setCode("");
      setAuthStep("confirm-sign-in");
      setMessage("Enter the one-time sign-in code sent to your email.");
    });
  }

  function handleConfirm(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      if (authStep === "confirm-sign-up") {
        await confirmSignUp({ username: email, confirmationCode: code });
        setAuthStep("signed-out");
        setCode("");
        setMessage("Account confirmed. Choose Sign in to receive a login code.");
        return;
      }

      const result = await confirmSignIn({ challengeResponse: code });
      if (!result.isSignedIn) throw new Error("Cognito requested another authentication step.");
      setAuthStep("signed-in");
      setMessage("Signed in. Your files are isolated by your Cognito user id.");
      await refresh();
    });
  }

  function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem("studyFile") as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    void run(async () => {
      await uploadDocument(file);
      input.value = "";
      setMessage("Uploaded. S3 is invoking Lambda; status may be pending briefly.");
      await refresh();
      window.setTimeout(() => void refresh(), 2500);
    });
  }

  function handleDelete(id: string) {
    void run(async () => {
      await deleteDocument(id);
      setMessage("Document removed from both S3 and RDS.");
      await refresh();
    });
  }

  return (
    <main>
      <header>
        <div className="eyebrow">AWS learning project</div>
        <h1>Study Vault</h1>
        <p>S3 files. Lambda events. PostgreSQL metadata. Passwordless access.</p>
      </header>

      <section className="status" aria-live="polite">{message}</section>

      {authStep !== "signed-in" ? (
        <section className="card auth-card">
          <h2>{authStep.startsWith("confirm") ? "Check your inbox" : "Open your vault"}</h2>
          {authStep.startsWith("confirm") ? (
            <form onSubmit={handleConfirm}>
              <label>
                One-time code
                <input
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  required
                />
              </label>
              <button disabled={busy}>Confirm code</button>
            </form>
          ) : (
            <form>
              <label>
                Email
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </label>
              <div className="button-row">
                <button disabled={busy} onClick={handleStartSignIn}>Sign in</button>
                <button className="secondary" disabled={busy} onClick={handleSignUp}>Create account</button>
              </div>
            </form>
          )}
        </section>
      ) : (
        <>
          <section className="card upload-card">
            <div>
              <h2>Add a study file</h2>
              <p>PDF, Markdown, text, JPEG, PNG, or WebP · maximum 10 MB</p>
            </div>
            <form onSubmit={handleUpload}>
              <input name="studyFile" type="file" accept=".pdf,.md,.txt,.jpg,.jpeg,.png,.webp" required />
              <button disabled={busy}>Upload to S3</button>
            </form>
          </section>

          <section className="card">
            <div className="section-heading">
              <h2>Your documents</h2>
              <button className="secondary small" onClick={() => void run(refresh)} disabled={busy}>Refresh</button>
            </div>
            {documents.length === 0 ? (
              <p className="empty">No files yet. Your first upload will appear here.</p>
            ) : (
              <ul className="documents">
                {documents.map((document) => (
                  <li key={document.id}>
                    <div>
                      <strong>{document.originalName}</strong>
                      <span>{formatBytes(document.sizeBytes)} · {new Date(document.createdAt).toLocaleString()}</span>
                    </div>
                    <span className={`pill ${document.status}`}>{document.status}</span>
                    <button className="danger small" onClick={() => handleDelete(document.id)} disabled={busy}>Delete</button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <button
            className="sign-out"
            onClick={() => void run(async () => {
              await signOut();
              setDocuments([]);
              setAuthStep("signed-out");
              setMessage("Signed out.");
            })}
          >
            Sign out
          </button>
        </>
      )}
    </main>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

