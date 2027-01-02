import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  UserRound,
} from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { signIn } from "../services/api";
import { Brand, Busy, Failure } from "../components/UI";

export function Auth({ signup = false }: { signup?: boolean }) {
  const [show, setShow] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<{ name?: string; password: string; email: string }>();
  const login = useMutation({
    mutationFn: (values: Parameters<typeof signIn>[1]) =>
      signIn(signup ? "signup" : "login", values),
  });
  return (
    <main className="auth">
      <section className="poster">
        <Brand />
        <div className="slogan">
          <h1>
            Share the trip.
            <br />
            Split the bill.
          </h1>
          <p>
            Group chats, shared expenses and simple
            <br className="hidden sm:block" /> settlements, all in one place.
          </p>
        </div>
        <img className="landscape" src="/lake.svg" alt="" />
      </section>
      <section className="entry">
        <form
          className="stack"
          noValidate
          onSubmit={handleSubmit((v) => login.mutate(v))}
        >
          <div>
            <h1>{signup ? "Create your account" : "Welcome back"}</h1>
            <p className="muted mt-2">
              {signup
                ? "Join your friends on SplitPing."
                : "Log in to your SplitPing account."}
            </p>
          </div>
          {signup && (
            <label>
              Full name
              <div className="field">
                <UserRound />
                <input
                  autoComplete="name"
                  placeholder="Your name"
                  {...register("name", {
                    validate: (v) => !!v?.trim() || "Enter your name",
                  })}
                />
              </div>
              <small>{errors.name?.message}</small>
            </label>
          )}
          <label>
            Email address
            <div className="field">
              <Mail />
              <input
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                {...register("email", {
                  required: "Enter your email",
                  pattern: {
                    value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                    message: "Enter a valid email",
                  },
                })}
              />
            </div>
            <small>{errors.email?.message}</small>
          </label>
          <label>
            Password
            <div className="field">
              <LockKeyhole />
              <input
                type={show ? "text" : "password"}
                placeholder={
                  signup ? "Create a password" : "Enter your password"
                }
                autoComplete={signup ? "new-password" : "current-password"}
                {...register("password", {
                  validate: (v) => !!v.trim() || "Enter your password",
                })}
              />
              <button
                type="button"
                aria-label={show ? "Hide password" : "Show password"}
                onClick={() => setShow(!show)}
              >
                {show ? <EyeOff /> : <Eye />}
              </button>
            </div>
            <small>{errors.password?.message}</small>
          </label>
          <Failure error={login.error} />
          <button className="primary" disabled={login.isPending}>
            {login.isPending ? (
              <Busy />
            ) : (
              <>
                {signup ? "Create account" : "Log in"}
                <ArrowRight size={19} />
              </>
            )}
          </button>
          <p className="muted text-center text-sm">
            {signup ? "Already a member?" : "Don't have an account?"}{" "}
            <Link to={signup ? "/login" : "/register"}>
              {signup ? "Log in" : "Sign up"}
            </Link>
          </p>
        </form>
      </section>
    </main>
  );
}
