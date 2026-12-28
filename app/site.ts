/** The public address of this copy of Unseen, for the sitemap and robots.txt. A school's own copy sets UNSEEN_SITE_URL. */
export const siteUrl = () => (process.env.UNSEEN_SITE_URL ?? "https://unseen.amplify.app").replace(/\/$/, "");
