import { toSafeHttpUrl } from "../../lib/safeUrl";

interface LinkArtifactBodyProps {
    url: string;
}

export default function LinkArtifactBody({
    url,
}: LinkArtifactBodyProps) {
    const safeUrl = toSafeHttpUrl(url);

    if (!safeUrl) {
        return <span className="nook-artifact__link">{url}</span>;
    }

    return (
        <a
            className="nook-artifact__link"
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
        >
            {url}
        </a>
    );
}
