# Vendors

Every outside service that stores or processes Haikuform data. Review
this list every quarter and whenever a service is added. For each, keep
its current security report (SOC 2 Type II or equivalent) and its data
processing agreement in the compliance folder; note the date you
downloaded them.

| Vendor                             | What it holds or sees                                      | Region / notes                    | Their report            | Their DPA      |
| ---------------------------------- | ---------------------------------------------------------- | --------------------------------- | ----------------------- | -------------- |
| Supabase                           | Everything stored: accounts, forms, responses, files, logs | The project's region              | Supabase trust centre   | Supabase DPA   |
| Vercel                             | Every request in transit; function logs                    | Functions region in `vercel.json` | Vercel trust centre     | Vercel DPA     |
| Resend                             | Email addresses and the content of emails sent             | —                                 | Resend security page    | Resend DPA     |
| PostHog                            | Product events with ids, never answers                     | The configured PostHog host       | PostHog trust page      | PostHog DPA    |
| Sentry                             | Error reports (scrubbed of answers)                        | —                                 | Sentry trust page       | Sentry DPA     |
| Anthropic                          | Form text, and minimised written answers when AI is asked  | Only with an API key set          | Anthropic trust centre  | Anthropic DPA  |
| Stripe                             | Payments, on the creator's own Stripe account; billing     | —                                 | Stripe security page    | Stripe DSA     |
| Razorpay                           | Payments, on the creator's own account                     | India                             | Razorpay security page  | Razorpay terms |
| Google (Sheets, Calendar, sign-in) | What a creator maps or connects                            | Only when a creator connects it   | Google Cloud compliance | Google DPA     |
| GitHub                             | Source code, CI logs; no customer data                     | —                                 | GitHub trust centre     | GitHub DPA     |

Integrations a creator turns on (HubSpot, Airtable, Notion, Slack,
Teams, Discord, Mailchimp and the rest in the integration catalogue)
receive what the creator sends them, under the creator's own account
with that service. List them for an auditor from
`src/domains/connectors/directory.ts`; they are the creator's vendors,
not Haikuform's, but the connection code is Haikuform's.

The public list for customers is `/legal/subprocessors`; keep the two in
step.
