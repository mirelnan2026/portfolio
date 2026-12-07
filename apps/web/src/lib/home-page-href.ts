/**
 * A place on the home page: a fragment, with a skill selection at most (`/#experience-sware`,
 * `/?skill=react#skills`). A link that comes from a server response is shown only in this shape (the chat's source
 * chips, job match's evidence), even though only our server sends them: anything else would be a link to another
 * path, another site or a script.
 */
export const homePageHref = /^\/(?:\?skill=[a-z0-9-]+)?#[a-z0-9-]+$/;
