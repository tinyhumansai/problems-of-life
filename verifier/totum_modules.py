"""Where the totum functions that the goal checker uses live, in the 0.11.0 release and in the releases after it.

Up to 0.11.0, totum kept each part in one module: `totum.checker`, `totum.library`, `totum.evidence`, `totum.orbits`,
`totum.prover_core` and `totum.witness`. totum's main after 0.11.0 put them in packages (totum PR #643,
"restructure source"): `totum.checking`, `totum.motions`, `totum.prover.core` and `totum.prover.witness`, and the
certificate checker's own functions in modules of `totum.certificates`. The functions themselves did not change,
so this module names each one once, from whichever layout is installed, and `formalize.py` reads them from here.

`checker`, `library`, `prover_core` and `witness` are the module, or a namespace of the same functions: a function
here is totum's own object, so `library._checked` is totum's dict and `prover_core.Field` its class.
"""

from importlib import import_module
from types import SimpleNamespace

from totum import certificates

try:  # 0.11.0 and before
    from totum import checker, library, prover_core, witness
    from totum.evidence import gather, shown_here
    from totum.orbits import _check_goal, _has_a_state, _how_long

    SPLIT = False
except ImportError:  # the releases after 0.11.0
    from totum.checking import checker, library
    from totum.checking.evidence import gather, shown_here
    from totum.motions.orbits import _check_goal, _has_a_state, _how_long

    SPLIT = True


def _gather(places):
    """A namespace of functions, each taken from the module it now lives in: {name: module}."""
    return SimpleNamespace(**{name: getattr(import_module(module), name) for name, module in places.items()})


if SPLIT:
    prover_core = _gather({
        "Field": "totum.prover", "field": "totum.prover", "partial": "totum.prover",
        "_all_names_in": "totum.prover", "_case_for": "totum.prover.core.given",
        "_at": "totum.prover.core.cases", "_in_bounds": "totum.prover.core.cases",
        "_keeps_whole": "totum.prover.core.cases", "_settled": "totum.prover.core.cases",
    })
    witness = _gather({
        "_Table": "totum.prover.witness.table", "_motion": "totum.prover.witness.motions",
        "Book": "totum.prover.witness.book", "_Writer": "totum.prover.witness.writer",
        "_one_of": "totum.prover.witness.writer", "_partial_residual": "totum.prover.witness.statements",
    })


# The certificate checker's own functions that the site reads, and the module of `totum.certificates` that has each
# after 0.11.0. In 0.11.0 they are all in `totum.certificates` itself. `cli/pol.py` (standard library only) looks
# them up the same way in `certificate_part`.
CERTIFICATE_PARTS = {
    "_FIELDS": "statement_reader",
    "_read_statement": "statement_reader",
    "_run": "witnesses",
    "_read_residual": "rules_numbers",
    "_formula_in_words": "printing",
    "_STEPS": "steps",
}


def certificate_part(name):
    """One of the certificate checker's functions, from the module that has it in the installed totum. None if it
    has none."""
    found = getattr(certificates, name, None)
    if found is None:
        try:
            found = getattr(import_module(f"{certificates.__name__}.{CERTIFICATE_PARTS[name]}"), name, None)
        except ImportError:
            found = None
    return found
