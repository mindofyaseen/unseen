import { LostPage } from "@/components/page/LostPage";
import s from "@/components/page/paper.module.css";
import SiteLayout from "./(site)/layout";

export const metadata = { title: "This page is not here: Unseen" };

/**
 * Every address no route has. It stands outside the site's folder, because only this file is built in
 * advance and arrives whole without a script, so it brings the site's header itself.
 */
export default function NotFound() {
  return (
    <SiteLayout>
      <LostPage eyebrow="Wrong address" title="This page is not here">
        <p className={s.lede}>
          A letter may be missing in the address or the page has moved. Check
          the address or choose a way on.
        </p>
      </LostPage>
    </SiteLayout>
  );
}
