# Vendored litmas (temporary)

`chemlean-0.2.0-py3-none-any.whl` is litmas built from commit
`e39362c51418c7fbd7e1b50f1d031a975d429151` (it has `--proofs` and `chemlean.certificates`). PyPI's
`chemlean` 0.2.0 has the same version number but predates both.

Why it is here: `tinyhumansai/litmas` became private on 2026-12-11, so a GitHub runner can no
longer `pip install git+https://github.com/tinyhumansai/litmas@…`. Giving the "Check answer" job a
token to clone it is not an option: that job runs code from the pull request.

Remove it before this repository goes public, and switch `LITMAS` in both workflows to whichever
comes first: a PyPI release of chemlean with `--proofs`, or the git URL if litmas is public again.

- Built with: `pip wheel --no-deps "git+https://github.com/tinyhumansai/litmas@e39362c51418c7fbd7e1b50f1d031a975d429151"`
- SHA-256: `6d92241c5286057a43f6b53d62882058dcd5402b0c3249bdda6101408fee3bb5`
- License: GPL-3.0-only (from the package metadata).
