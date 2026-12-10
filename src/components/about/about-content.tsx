import { siteConfig } from "@/config/site"
import { cn } from "@/lib/utils"
import { cardVariants } from "@/components/ui/card"
import { TextLink } from "@/components/ui/text-link"
import Container from "@/components/container"
import Header, { SectionHeading } from "@/components/header"

const external = { target: "_blank", rel: "noopener noreferrer" } as const

const AboutContent = () => {
  const [author] = siteConfig.metatags.default.authors

  return (
    <Container size="sm" className="space-y-8">
      <div>
        <Header
          title="About NTUMods"
          subtitle="A free, independent planner for NTU students."
        />
      </div>

      <p className="text-sm">
        NTUMods is a free timetable planner, module catalogue and exam schedule
        for students at Nanyang Technological University (NTU) in Singapore. It
        helps you plan a semester before STARS registration opens: compare class
        indexes, spot clashes, check exam dates and share your timetable. You do
        not need an account, and your plans stay in your browser.
      </p>

      <section className={cn(cardVariants(), "space-y-3 p-5 text-sm")}>
        <SectionHeading>What you can do</SectionHeading>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            Build up to five timetables in the{" "}
            <TextLink href="/timetable">timetable planner</TextLink>, with clash
            checks, a timetable generator and walking times between venues.
          </li>
          <li>
            Search every NTU module in the{" "}
            <TextLink href="/mods">module catalogue</TextLink>, with academic
            units, prerequisites, class indexes and exam dates. Records go back
            to AY2014 Semester 1.
          </li>
          <li>
            Check the <TextLink href="/exams">exam schedule</TextLink> and the{" "}
            <TextLink href="/calendar">academic calendar</TextLink>.
          </li>
          <li>
            Use the <TextLink href="/tools">student tools</TextLink>, such as
            the CGPA planner and the FGO optimiser.
          </li>
        </ul>
      </section>

      <section className={cn(cardVariants(), "space-y-3 p-5 text-sm")}>
        <SectionHeading>Who runs it</SectionHeading>
        <p>
          NTUMods is built and maintained by one developer,{" "}
          <TextLink href={author.url} {...external}>
            {author.name}
          </TextLink>
          . It is an independent project. It is not affiliated with, endorsed by
          or operated by Nanyang Technological University. The site is free, has
          no adverts, and is supported by{" "}
          <TextLink href={siteConfig.links.sponsor} {...external}>
            GitHub sponsors
          </TextLink>{" "}
          and{" "}
          <TextLink href={siteConfig.links.coffee} {...external}>
            Buy Me a Coffee
          </TextLink>
          .
        </p>
      </section>

      <section className={cn(cardVariants(), "space-y-3 p-5 text-sm")}>
        <SectionHeading>Where the data comes from</SectionHeading>
        <p>
          Module, class index and exam data comes from NTU&apos;s publicly
          accessible course systems and is refreshed when NTU publishes a new
          semester. It can be late, incomplete or wrong. Always confirm class
          times, venues and exam details in STARS and other official NTU systems
          before you register.
        </p>
      </section>

      <section className={cn(cardVariants(), "space-y-3 p-5 text-sm")}>
        <SectionHeading>Open source and open data</SectionHeading>
        <p>
          The code is open source under the MIT licence on{" "}
          <TextLink href={siteConfig.links.repo} {...external}>
            GitHub
          </TextLink>
          . Developers and AI assistants can read the same course data through a
          free <TextLink href="/developers/api">REST API</TextLink> and an{" "}
          <TextLink href="/developers/mcp">MCP server</TextLink>. Neither needs
          an API key or a sign-up.
        </p>
      </section>

      <section className={cn(cardVariants(), "space-y-3 p-5 text-sm")}>
        <SectionHeading>Get in touch</SectionHeading>
        <p>
          To report a bug, flag wrong data or suggest a feature, see the{" "}
          <TextLink href="/contact">contact page</TextLink>. How the site
          handles your data is in the{" "}
          <TextLink href="/privacy">Privacy Policy</TextLink>, and the rules for
          using it are in the <TextLink href="/terms">Terms of Use</TextLink>.
        </p>
      </section>
    </Container>
  )
}

export default AboutContent
