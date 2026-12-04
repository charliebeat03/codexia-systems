-- Link the delivery workspace to the GitHub repository without granting repository access.
alter table public.projects
  add column if not exists github_repo_url text,
  add column if not exists github_repo_visibility text not null default 'private'
    check (github_repo_visibility in ('private','public'));

alter table public.projects
  add constraint projects_github_repo_url_https_check
  check (github_repo_url is null or github_repo_url ~ '^https://github\\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/?$')
  not valid;

alter table public.projects
  validate constraint projects_github_repo_url_https_check;

comment on column public.projects.github_repo_url is 'Canonical GitHub repository URL. Repository permissions remain managed in GitHub and are never granted by Codexia.';
