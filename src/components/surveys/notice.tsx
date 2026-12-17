/** A plain respondent-facing message (P3 spec 40): a closed or answered
 * survey link, unsubscribing. No brand: it may be a white-label form's. */
export function SurveyNotice({
  title,
  body,
  children,
}: {
  title: string;
  body?: string;
  children?: React.ReactNode;
}) {
  return (
    <main className="grid min-h-dvh place-items-center bg-[#f6f4f1] p-6 text-[#17181c]">
      <div className="max-w-md rounded-[18px] border border-[#e6e3dd] bg-white p-7 text-center">
        <h1 className="text-[20px] font-bold">{title}</h1>
        {body && <p className="mt-2 text-[14px] text-[#6b6a66]">{body}</p>}
        {children}
      </div>
    </main>
  );
}
