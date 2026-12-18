/**
 * The hidden field on every form of the marketing site (added by
 * scripts/build-website.ts). People never see it; bots that fill in
 * every input do, and a post that has it filled is dropped quietly.
 */
export const HONEYPOT_FIELD = "company_website";
