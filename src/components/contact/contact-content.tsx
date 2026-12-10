import { siteConfig } from "@/config/site"
import { cn } from "@/lib/utils"
import { cardVariants } from "@/components/ui/card"
import { TextLink } from "@/components/ui/text-link"
import Container from "@/components/container"
import Header, { SectionHeading } from "@/components/header"

const external = { target: "_blank", rel: "noopener noreferrer" } as const

const ContactContent = () => {
  return (
    <Container size="sm" className="space-y-8">
      <div>
        <Header
          title="Contact"
          subtitle="How to reach the person who runs NTUMods."
        />
      </div>

      <p className="text-sm">
        NTUMods is run by one developer, so pick the channel that fits your
        message and it will reach the right place. Please check the{" "}
        <TextLink href="/faq">FAQ</TextLink> first: many questions about
        timetables, data and privacy are already answered there. NTUMods is not
        affiliated with NTU and cannot help with STARS, registration, fees or
        your student account. Contact NTU directly for those.
      </p>

      <section className={cn(cardVariants(), "space-y-3 p-5 text-sm")}>
        <SectionHeading>Feedback, questions and wrong data</SectionHeading>
        <p>
          Use the <TextLink href="/feedback">feedback form</TextLink>. It goes
          straight to the maintainer. For wrong module data, include the module
          code and the semester. You can attach your local timetable data to
          help reproduce a problem; it is only sent if you choose to include it.
        </p>
      </section>

      <section className={cn(cardVariants(), "space-y-3 p-5 text-sm")}>
        <SectionHeading>Bugs and feature requests</SectionHeading>
        <p>
          Open an issue on{" "}
          <TextLink href={`${siteConfig.links.repo}/issues`} {...external}>
            GitHub
          </TextLink>
          . Issues are public, so do not include personal details. Pull requests
          are welcome too; see the{" "}
          <TextLink
            href={`${siteConfig.links.repo}/blob/main/CONTRIBUTING.md`}
            {...external}>
            contributing guide
          </TextLink>
          .
        </p>
      </section>

      <section className={cn(cardVariants(), "space-y-3 p-5 text-sm")}>
        <SectionHeading>Security issues</SectionHeading>
        <p>
          Report a vulnerability privately through a{" "}
          <TextLink
            href={`${siteConfig.links.repo}/security/advisories/new`}
            {...external}>
            GitHub security advisory
          </TextLink>
          , not a public issue. The{" "}
          <TextLink
            href={`${siteConfig.links.repo}/blob/main/SECURITY.md`}
            {...external}>
            security policy
          </TextLink>{" "}
          says what is in scope.
        </p>
      </section>

      <section className={cn(cardVariants(), "space-y-3 p-5 text-sm")}>
        <SectionHeading>Developers and AI assistants</SectionHeading>
        <p>
          The <TextLink href="/developers">developer docs</TextLink> cover the
          free REST API, open data files and MCP server. They need no API key,
          so there is nothing to request. Questions about them go through the
          feedback form or GitHub, as above.
        </p>
      </section>

      <p className="text-muted-foreground text-xs">
        NTUMods operates from Singapore. Read more{" "}
        <TextLink href="/about" variant="muted">
          about NTUMods
        </TextLink>
        .
      </p>
    </Container>
  )
}

export default ContactContent
