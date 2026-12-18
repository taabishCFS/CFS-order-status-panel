import { useParams } from "react-router";
import Page from "../ui/SupportTicketPage.jsx";

export default function SupportTicketRoute() {
  const { id } = useParams();
  return <Page key={id} id={id} />;
}
