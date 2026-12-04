export const statusLabel = {
  draft: "Черновик", pending: "Ожидает оплаты", paid: "Нужен ответ",
  answered: "Ответ опубликован", expired: "В архиве",
} as const;

export type ConsultationSummary = {
  id: string;
  status: keyof typeof statusLabel;
  buyer_name: string | null;
  buyer_email: string | null;
  buyer_locale: string | null;
  created_at: string;
  paid_at: string | null;
  answered_at: string | null;
  expires_at: string | null;
  revision: number;
};

export type ConsultationDetail = ConsultationSummary & {
  question_text: string | null;
  questionUrl: string | null;
  answerUrl: string | null;
  publicPath: string | null;
  canPublish: boolean;
};
