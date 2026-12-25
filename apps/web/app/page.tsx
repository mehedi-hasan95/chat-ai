"use client"

import { getSessionAction, signOutAction } from "@/actions/auth-server-action"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Button } from "@workspace/ui/components/button"

export default function Page() {
  const queryClient = useQueryClient()

  const {
    data: session,
    isPending,
    isError,
  } = useQuery({
    queryKey: ["session"],
    queryFn: getSessionAction,
  })

  const { mutate: signOut, isPending: isSigningOut } = useMutation({
    mutationFn: signOutAction,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["session"] })
    },
  })

  return (
    <div className="flex min-h-svh p-6">
      <div className="flex max-w-md min-w-0 flex-col gap-4 text-sm leading-loose">
        <h1 className="font-medium">Session</h1>

        {isPending ? (
          <p>Loading...</p>
        ) : isError ? (
          <p>Failed to load session</p>
        ) : session?.ok ? (
          <pre className="overflow-auto rounded-md bg-muted p-2 font-mono text-xs">
            {JSON.stringify(session.data, null, 2)}
          </pre>
        ) : (
          <p>Not signed in</p>
        )}

        <Button onClick={() => signOut()} disabled={isSigningOut}>
          Sign out
        </Button>
      </div>
    </div>
  )
}
