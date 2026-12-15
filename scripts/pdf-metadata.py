"""Grava metadados nos PDFs do currículo (título, autor, assunto, palavras-chave e idioma).

Chamado por scripts/build-pdf.js. Requer: pip install pikepdf
"""
import pikepdf

META = {
    "pt": {
        "title": "Vitor Ivo Santiago Alves | Infraestrutura de TI e Governança",
        "subject": "Currículo: analista de infraestrutura de TI no Senar-MT, Cuiabá (MT)",
        "keywords": "infraestrutura de TI; VMware vCenter; ESXi; Sophos XGS; Cisco; Windows Server; Active Directory; Hyper-V; PowerShell; governança de TI; COBIT; Termos de Referência; licitações; LGPD; Engenharia da Computação; Cuiabá",
        "lang": "pt-BR",
    },
    "en": {
        "title": "Vitor Ivo Santiago Alves | IT Infrastructure and Governance",
        "subject": "Resume: IT infrastructure analyst at Senar-MT, Cuiabá (MT), Brazil",
        "keywords": "IT infrastructure; VMware vCenter; ESXi; Sophos XGS; Cisco; Windows Server; Active Directory; Hyper-V; PowerShell; IT governance; COBIT; technical specifications; public procurement; LGPD; Computer Engineering; Cuiabá",
        "lang": "en-US",
    },
}

for code, m in META.items():
    path = f"curriculo-vitor-alves-{code}.pdf"
    with pikepdf.open(path, allow_overwriting_input=True) as pdf:
        with pdf.open_metadata(set_pikepdf_as_editor=False) as xmp:
            xmp["dc:title"] = m["title"]
            xmp["dc:creator"] = ["Vitor Ivo Santiago Alves"]
            xmp["dc:description"] = m["subject"]
            xmp["pdf:Keywords"] = m["keywords"]
            xmp["dc:language"] = [m["lang"]]
        pdf.docinfo["/Title"] = m["title"]
        pdf.docinfo["/Author"] = "Vitor Ivo Santiago Alves"
        pdf.docinfo["/Subject"] = m["subject"]
        pdf.docinfo["/Keywords"] = m["keywords"]
        pdf.Root["/Lang"] = pikepdf.String(m["lang"])
        pdf.Root["/ViewerPreferences"] = pikepdf.Dictionary(DisplayDocTitle=True)
        pdf.save(path)
    print("metadados gravados:", path)
