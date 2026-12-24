import { Button } from "@workspace/ui/components/button"
import { Spinner } from "@workspace/ui/components/spinner"

interface Props {
  className?: string
  title?: string
}
export const LoadingButton = ({ className, title = "Loading..." }: Props) => {
  return (
    <Button disabled className={className}>
      <Spinner data-icon="inline-start" />
      {title}
    </Button>
  )
}
