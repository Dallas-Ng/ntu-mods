import { siteConfig } from "@/config/site"
import { cn } from "@/lib/utils"
import { cardVariants } from "@/components/ui/card"
import { TextLink } from "@/components/ui/text-link"
import Container from "@/components/container"
import Header, { SectionHeading } from "@/components/header"

const TermsContent = () => {
  return (
    <Container size="sm" className="space-y-8">
      <div>
        <Header
          title="Terms of Use"
          subtitle="Last updated: 23 December 2026"
        />
      </div>

      <p className="text-sm">
        By using NTUMods (&quot;we&quot;, &quot;us&quot;) at ntumods.com (the
        &quot;Service&quot;), you agree to these terms. If you do not agree,
        please do not use the Service.
      </p>

      <section className={cn(cardVariants(), "space-y-3 p-5 text-sm")}>
        <SectionHeading>Using the service</SectionHeading>

        <p>
          NTUMods is a free, open-source tool for planning NTU timetables and
          browsing module, index, vacancy, exam, academic calendar and programme
          AU data. You may use the website for personal, non-commercial
          planning, and you may use the documented public API, public JSON data
          files and MCP server for personal, non-commercial student projects and
          AI tools under the{" "}
          <TextLink href="/developers#terms">developer terms</TextLink>. Do not
          misuse the Service: do not attempt to disrupt it, overload it, scrape
          it beyond those documented surfaces, or bypass its rate limits. The
          MCP server is read-only and free to use from AI assistants, but it is
          provided as is and its answers may be late, incomplete or wrong.
        </p>
      </section>

      <section className={cn(cardVariants(), "space-y-3 p-5 text-sm")}>
        <SectionHeading>Not affiliated with NTU</SectionHeading>

        <p>
          NTUMods is an independent project. It is not affiliated with, endorsed
          by, sponsored by or operated by Nanyang Technological University.
          NTU&apos;s names and marks belong to Nanyang Technological University.
          Course data comes from public NTU sources and may be late, incomplete
          or wrong. Always confirm class indexes, timings, venues, exam details
          and graduation requirements with official NTU systems before you
          register or rely on them.
        </p>
      </section>

      <section className={cn(cardVariants(), "space-y-3 p-5 text-sm")}>
        <SectionHeading>No warranty</SectionHeading>

        <p>
          The Service is provided &quot;as is&quot; and &quot;as
          available&quot;, without warranties of any kind. We do not guarantee
          it will be accurate, uninterrupted or error free, and results from
          tools such as the CGPA planner or FGO optimiser are estimates only.
        </p>
      </section>

      <section className={cn(cardVariants(), "space-y-3 p-5 text-sm")}>
        <SectionHeading>Limitation of liability</SectionHeading>

        <p>
          To the extent permitted by law, we are not liable for any loss arising
          from your use of, or inability to use, the Service, including missed
          registrations, clashes, or decisions made on the basis of its data.
          Nothing in these terms limits liability that cannot be limited by law,
          or your statutory rights as a consumer.
        </p>
      </section>

      <section className={cn(cardVariants(), "space-y-3 p-5 text-sm")}>
        <SectionHeading>Your data and privacy</SectionHeading>

        <p>
          Your timetable and settings are stored in your browser. How we handle
          analytics, cookies and your choices is described in the{" "}
          <TextLink href="/privacy">Privacy Policy</TextLink>.
        </p>
      </section>

      <section
        id="open-source-and-content"
        className={cn(cardVariants(), "space-y-3 p-5 text-sm")}>
        <SectionHeading>Open source and content</SectionHeading>

        <p>
          The source code is published on{" "}
          <TextLink
            href={siteConfig.links.repo}
            target="_blank"
            rel="noopener noreferrer">
            GitHub
          </TextLink>{" "}
          under the MIT licence in its repository. That licence covers the
          source code only.
        </p>

        <p>
          Underlying module, class index, vacancy, exam, academic calendar and
          programme AU data originates from public NTU sources and remains
          subject to NTU&apos;s rights and{" "}
          <TextLink
            href="https://www.ntu.edu.sg/legal/terms-of-use"
            target="_blank"
            rel="noopener noreferrer">
            Terms of Use
          </TextLink>
          . NTUMods cleans, normalises and packages this data into JSON for
          convenience, but grants no licence over NTU&apos;s underlying data,
          course descriptions or footnotes. Articles and site design remain with
          their authors unless stated otherwise.
        </p>
      </section>

      <section className={cn(cardVariants(), "space-y-3 p-5 text-sm")}>
        <SectionHeading>Changes, contact and governing law</SectionHeading>

        <p>
          We may change these terms or the Service at any time, and will update
          the date above. Continued use after a change means you accept it.
          These terms are governed by the laws of Singapore, without affecting
          any mandatory consumer rights you have in your country of residence.
        </p>

        <p>
          For questions, data enquiries or takedown requests, email{" "}
          <TextLink href={`mailto:${siteConfig.email}`}>
            {siteConfig.email}
          </TextLink>{" "}
          or use the <TextLink href="/feedback">feedback form</TextLink>.
        </p>
      </section>
    </Container>
  )
}

export default TermsContent
