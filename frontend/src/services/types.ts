export type Member = {
  _id: string;
  name: string;
  email: string;
  upiId?: string;
};
export type Group = {
  _id: string;
  name: string;
  members: Member[];
  createdBy: string;
  inviteCode: string;
};
export type Message = {
  _id: string;
  group: string;
  sender: Member;
  content: string;
  createdAt: string;
};
export type Messages = { messages: Message[]; nextBefore: string | null };
export type Transfer = { from: string; to: string; amount: number };
export type Status = "PENDING" | "CONFIRMED" | "REJECTED";
export type Settlement = {
  _id: string;
  group: string;
  from: Member;
  to: Member;
  amount: number;
  status: Status;
  createdAt: string;
};
export type Dashboard = {
  owed: number;
  receivable: number;
  net: number;
  groups: {
    groupId: string;
    name: string;
    net: number;
    people: { userId: string; name: string; net: number }[];
    settlements: (Transfer & {
      id: string;
      fromName: string;
      toName: string;
      status: Status;
      createdAt: string;
    })[];
  }[];
};
export type Split = "EQUAL" | "EXACT" | "PERCENTAGE";
type Share = { user: Member; amount: number };
export type Expense = {
  _id: string;
  group: string;
  title: string;
  totalAmount: number;
  splitType: Split;
  paidBy: Share[];
  splits: Share[];
  createdBy: Member | string;
  date: string;
  createdAt: string;
};
export type Draft = {
  title: string | null;
  amount: number | null;
  date: string | null;
  splitType: Split | null;
  paidBy: { user: string; amount: number }[];
  splits: { user: string; amount?: number; percentage?: number }[];
};
export type Preview = {
  draft: Draft;
  questions: string[];
  ready: boolean;
  transcript?: string;
  items?: { name: string; amount: number | null }[];
};
