import { Inbox } from "@/components/Inbox";
import { listMessages } from "@/lib/inbox";

export default function Page() {
  return <Inbox messages={listMessages()} />;
}
