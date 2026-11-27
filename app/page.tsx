import HeroSection01 from "@/components/ui/hero-section-01";
import { AboutSaire } from "@/components/sections/about-saire";
import { AreasOfExamination } from "@/components/sections/areas-of-examination";
import { FeaturedInvestigation } from "@/components/sections/featured-investigation";
import { FinalEngagement } from "@/components/sections/final-engagement";
import { HowItWorks } from "@/components/sections/how-it-works";
import { LatestResearch } from "@/components/sections/latest-research";
import { ResearchEvidence } from "@/components/sections/research-evidence";
import { IdentityStrip } from "@/components/sections/identity-strip";
import { ReaderLogin } from "@/components/sections/reader-login";
import { SiteFooter } from "@/components/sections/site-footer";
import { Standards } from "@/components/sections/standards";

export default function Home() {
  return (
    <>
      <HeroSection01>
        <FeaturedInvestigation />
        <AreasOfExamination />
        <LatestResearch />
        <ResearchEvidence />
        <HowItWorks />
        <AboutSaire />
        <Standards />
        <FinalEngagement />
      </HeroSection01>
      <IdentityStrip />
      <ReaderLogin />
      <SiteFooter />
    </>
  );
}
