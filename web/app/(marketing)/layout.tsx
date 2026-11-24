import { Footer } from "@/components/marketing/landing/Footer";
import { SiteNav } from "@/components/marketing/site-nav/SiteNav";

export default function MarketingLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <SiteNav />
      {children}
      <Footer />
    </>
  );
}
