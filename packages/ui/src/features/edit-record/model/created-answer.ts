import { isRecord } from "@admigo/core/primitives";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";

type Row = Readonly<Record<string, unknown>>;

const CREATED = "admigoCreated";

export function createdState(answer: Row) {
  return <T extends object>(previous: T): T & { readonly [CREATED]: Row } => ({
    ...previous,
    [CREATED]: answer,
  });
}

export function useCreatedAnswer(): Row | undefined {
  const navigate = useNavigate();
  const handed = useRouterState({
    select: (state) => {
      const own: unknown = Reflect.get(state.location.state, CREATED);
      return isRecord(own) ? own : undefined;
    },
  });
  const [answer] = useState(handed);
  useEffect(() => {
    if (handed === undefined) return;
    void navigate({
      to: ".",
      replace: true,
      state: (previous) => {
        const rest = { ...previous };
        Reflect.deleteProperty(rest, CREATED);
        return rest;
      },
    });
  }, [handed, navigate]);
  return answer;
}
