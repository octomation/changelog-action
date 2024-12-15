// The schema of a changelog record: one announcement, written as
// changelog/<date>-<project>-<key>/index.json in a changelog repository,
// with its picture next to it.
//
//   cue vet -c -d '#Release' schema/changelog.cue index.json
//
// Vet a record with the definition of its type (#Release, #Milestone,
// #Revival): #Record reports a failure as an empty disjunction. Every key is
// required: a record says null where it has nothing to say.
// changelog-action writes releases and checks every record it writes against
// #Release before the commit. A changelog repository accepts records of every
// type and checks them with the package of the action at the version it pins:
// the action owns the contract, the repository follows it.
//
// What CUE cannot see, `changelog-action check` (scripts/check.mjs) checks
// across the records: the directory is <UTC day of published_at>-<project.name>-<key>,
// where the key is the tag, the milestone or "revived", and holds index.json
// and the picture only; thumb matches the picture; one project.name belongs
// to one repository_id, for good; a record published by the action is
// admitted by the repository's PUB_CHANGELOG.
package changelog

import (
	"strings"
	"time"
)

// One record, of one of the types below.
#Record: #Release | #Milestone | #Revival

// A stable release of a project, published by its release workflow.
#Release: {
	_common
	type!: "release"
	// The stable tag; the key of the record in its path.
	tag!: #Tag
	repository!: string
	// The commit the tag points to.
	sha!: =~"^[0-9a-f]{40}$"
	links!: {
		// The GitHub release.
		release!: "https://github.com/\(repository)/releases/tag/\(tag)"
		// The release note on the project's own site, if it has one.
		notes!: #URL | null
	}
}

// A step of a project without a release: a research milestone closed,
// a site redesigned, a project started (the milestone "started"). Research
// news and site news differ by project.kind.
#Milestone: {
	_common
	type!: "milestone"
	// The key of the record in its path, in kebab-case: "redesign",
	// "started"; never "revived", the key of a revival.
	milestone!: #Name & !="revived"
	links!: {
		// Where to read about it.
		page!: #URL | null
	}
}

// A project brought back to life, such as a hub that was down.
#Revival: {
	_common
	type!: "revival"
	links!: {
		page!: #URL | null
	}
}

_common: {
	schema!: 1
	project!: #Project
	// The repository the record is about, as it was named then.
	repository!: =~"^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$"
	// Its GitHub id, which survives a transfer or a rename.
	repository_id!: int & >0
	// When it happened, in UTC to the second; the date in the path is its day.
	published_at!: time.Format(time.RFC3339) & =~"^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$"
	// The headline in the feed and on the profile card, without a closing
	// period: "Deadline windows for you and your agents".
	slogan!: #Slogan
	// One or two sentences of what it brings.
	description!: (#Line & strings.MaxRunes(400)) | null
	// The picture next to the record, if there is one.
	thumb!: "thumb.png" | null
	// Who wrote the record: "octomation/changelog-action@v0.1.0", or
	// "manual" for a record written by hand.
	publisher!: "manual" | =~"^[A-Za-z0-9-]+/[A-Za-z0-9._-]+@v\\d+\\.\\d+\\.\\d+$"
}

// The card of a project, as it was at the time of the record.
#Project: {
	// The name in the path and in the registry of the changelog repository.
	name!: #Name
	// One emoji, from the description of the repository: no ASCII, letters,
	// digits, spaces or controls.
	emoji!: (string & strings.MinRunes(1) & strings.MaxRunes(8) & !~"[\\x00-\\x7f\\p{L}\\p{N}\\p{Z}\\p{Cc}]") | null
	// What the project is, from the description of the repository.
	about!: #Line | null
	// The homepage of the repository, when it has an https one; else null,
	// and the name leads to the repository.
	url!: #URL | null
	kind!: #Kind | null
}

// The link of a release for the hubs: what a hub's record keeps under
// neighbors.changelog, printed by command link of the action. url is the
// note of the release, the links.notes of its record: notes-url with the
// tag; slogan is the slogan of the record, when it passes #LinkSlogan.
//
//   cue vet -c -d '#Link' schema/changelog.cue link.json
#Link: close({
	url!:    #URL
	slogan?: #LinkSlogan
})

// The slogan of a record, as a release note gives it: one line of at most
// 48 characters, without a closing period; an ellipsis stays.
#Slogan: #Line & strings.MaxRunes(48) & !~"[^.]\\.$"

// The slogan of a link: the slogan of the record, in the line every hub
// takes: no white space but U+0020, and not a lone period.
#LinkSlogan: #Slogan & !~"[\\x{00A0}\\x{1680}\\x{2000}-\\x{200A}\\x{202F}\\x{205F}\\x{3000}]" & !="."

#Kind: "cli" | "app" | "action" | "service" | "library" | "research" | "catalog" | "template" | "site"

#Tag: =~"^v(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)$"

#Name: =~"^[a-z0-9]+(-[a-z0-9]+)*$"

// An https URL with a host name and the plain characters only: no quotes,
// angle brackets, backslashes, spaces, controls or user info. It may hold
// & ; $ ( ): escape it in HTML, and never put it unquoted on a shell line.
#URL: =~"^https://[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]+)?([/?#][A-Za-z0-9._~:/?#@!$&()*+,;=%-]*)?$"

// One line of text, trimmed, with single spaces.
#Line: string & =~"^\\S" & =~"\\S$" & !~"[\\p{Cc}\\x{2028}\\x{2029}]" & !~"\\s{2}"
