"use client";
import { Plus } from "lucide-react";
import { ActionMenu } from "@/components/action-menu";
import { NewOpportunityButton } from "@/components/opportunity-form";
import { NewBookingButton } from "@/components/booking-forms";
import { NewExpenseButton, RecordPaymentButton, type EventOption } from "@/components/finance-forms";
import { NewTaskButton } from "@/components/tasks";
import { NewContactButton } from "@/components/forms";
import { buttonClass } from "@/components/ui";

export interface QuickAddData {
  me: string; team: { id: string; name: string }[]; canPay: boolean; canBook: boolean; resources: string[]; events: EventOption[]; categories: { id: string; name: string }[];
}

/** "+ Nuovo" sempre a portata di mano, in ogni pagina. */
export function QuickAdd({ me, team, canPay, canBook, resources, events, categories }: QuickAddData) {
  return (
    <ActionMenu label="Nuovo" triggerClass={buttonClass("primary", "md", "shrink-0")} trigger={<><Plus size={16} aria-hidden="true" />Nuovo</>}>
      <NewOpportunityButton menu companies={[]} />
      {canBook && <NewBookingButton menu resources={resources} canPay={canPay} />}
      {canPay && <RecordPaymentButton menu events={events} />}
      {canPay && <NewExpenseButton menu categories={categories} events={events} />}
      <NewTaskButton menu revalidate="/dashboard" team={team} me={me} />
      <NewContactButton menu />
    </ActionMenu>
  );
}
