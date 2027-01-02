"""
connectors/
-----------
One module per supplier. Each exposes a fetch() function that returns
the Path to the saved raw file (or raises connectors.base.FetchError).

Run any connector directly to test it on its own:
    python connectors/maison_reproductions.py
"""
