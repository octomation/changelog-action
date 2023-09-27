import { Footer, Layout, Navbar } from 'nextra-theme-docs'
import { Head } from 'nextra/components'
import { getPageMap } from 'nextra/page-map'
import 'nextra-theme-docs/style.css'
import './globals.css'
import './brand.css'
import './landing.css'
import { siteUrl } from '../site.mjs'
import { groupReleases } from '../navigation.mjs'

export const metadata = {
  title: { default: 'changelog-action — Releases announce themselves.', template: '%s · changelog-action' },
  description: 'A GitHub Action that publishes the announcement of a stable release: one record, changelog/<date>-<project>-<tag>/index.json with the project’s picture next to it, built from the project at the tag, checked against one schema and written into the changelog repository the caller names in one commit signed by GitHub.',
  metadataBase: new URL(siteUrl),
  icons: { icon: `${process.env.BASE_PATH || ''}/icon.svg` },
}

function withExportLinks(items) {
  return items.map(item => ({
    ...item,
    ...('frontMatter' in item && { href: item.href || `${item.route.replace(/\/$/, '')}/` }),
    ...(item.children && { children: withExportLinks(item.children) }),
  }))
}

export default async function RootLayout({ children }) {
  return (
    <html lang="en" dir="ltr" suppressHydrationWarning>
      <Head color={{ hue: 252, saturation: 61, lightness: { light: 50, dark: 78 } }} backgroundColor={{ light: 'rgb(248, 248, 252)', dark: 'rgb(18, 19, 28)' }}>
        {/* The site has its own dark theme, and the illustrations their own palette. */}
        <meta name="darkreader-lock" />
      </Head>
      <body>
        <Layout
          navbar={<Navbar logo={<span className="wordmark"><span className="brand-emoji" aria-hidden="true">📣</span>changelog-action</span>} projectLink="https://github.com/octomation/changelog-action" />}
          pageMap={withExportLinks(groupReleases(await getPageMap()))}
          docsRepositoryBase="https://github.com/octomation/changelog-action/tree/main/docs"
          footer={<Footer><div className="site-footer"><span><b>changelog-action</b> <span>Releases announce themselves.</span></span><span>MIT © {new Date().getFullYear()} <a href="https://github.com/octolab">OctoLab</a></span></div></Footer>}
          search={null}
          copyPageButton={false}
          feedback={{ content: 'Something unclear?', link: 'https://github.com/octomation/changelog-action/issues/new' }}
          nextThemes={{ defaultTheme: 'system' }}
        >
          {children}
        </Layout>
      </body>
    </html>
  )
}
