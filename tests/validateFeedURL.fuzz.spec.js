import { expect } from "chai";
import { validateFeedURL } from "../src/services/canvasFeed.js";

describe("validateFeedURL - Fuzz Testing", () => {
  describe("Malicious Hostnames", () => {
    it("rejects hostname with subdomain prefix to bypass validation", () => {
      const maliciousURLs = [
        "https://canvas.uw.edu.evil.com/feeds/calendars/user_abc123.ics",
        "https://evil.canvas.uw.edu/feeds/calendars/user_abc123.ics",
        "https://canvas.uw.edu.attacker.com/feeds/calendars/user_abc123.ics",
        "https://xn--canvas.uw.edu/feeds/calendars/user_abc123.ics",
      ];

      maliciousURLs.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("rejects hostname with lookalike Unicode/punycode domains", () => {
      const lookalikes = [
        "https://xn--canvas-xx1.uw.edu/feeds/calendars/user_abc123.ics",
        "https://cаnvas.uw.edu/feeds/calendars/user_abc123.ics",
        "https://canvas.uw.еdu/feeds/calendars/user_abc123.ics",
      ];

      lookalikes.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("rejects IP addresses disguised as canvas.uw.edu", () => {
      const ipAddresses = [
        "https://127.0.0.1/feeds/calendars/user_abc123.ics",
        "https://192.168.1.1/feeds/calendars/user_abc123.ics",
        "https://localhost/feeds/calendars/user_abc123.ics",
        "https://0.0.0.0/feeds/calendars/user_abc123.ics",
      ];

      ipAddresses.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("rejects hostname with trailing dots or spaces", () => {
      const malformed = [
        "https://canvas.uw.edu./feeds/calendars/user_abc123.ics",
        "https://canvas.uw.edu /feeds/calendars/user_abc123.ics",
      ];

      malformed.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("rejects hostname with percent-encoded characters", () => {
      const encoded = [
        "https://%63anvas.uw.edu/feeds/calendars/user_abc123.ics",
        "https://canvas.uw.%65du/feeds/calendars/user_abc123.ics",
      ];

      encoded.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });
  });

  describe("Protocol Confusion Attacks", () => {
    it("rejects non-HTTPS protocols", () => {
      const protocols = [
        "http://canvas.uw.edu/feeds/calendars/user_abc123.ics",
        "ftp://canvas.uw.edu/feeds/calendars/user_abc123.ics",
        "file://canvas.uw.edu/feeds/calendars/user_abc123.ics",
        "javascript://canvas.uw.edu/feeds/calendars/user_abc123.ics",
        "data://canvas.uw.edu/feeds/calendars/user_abc123.ics",
        "telnet://canvas.uw.edu/feeds/calendars/user_abc123.ics",
      ];

      protocols.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("rejects uppercase and mixed-case protocols before https://", () => {
      const mixedCase = [
        "HTTP://canvas.uw.edu/feeds/calendars/user_abc123.ics",
      ];

      mixedCase.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("rejects double-encoded protocol confusion attempts", () => {
      const doubleEncoded = [
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics%253F",
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics%25%32%46",
      ];

      doubleEncoded.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });
  });

  describe("Port Manipulation Attacks", () => {
    it("rejects URLs with non-standard ports", () => {
      const ports = [
        "https://canvas.uw.edu:80/feeds/calendars/user_abc123.ics",
        "https://canvas.uw.edu:8080/feeds/calendars/user_abc123.ics",
        "https://canvas.uw.edu:443/feeds/calendars/user_abc123.ics",
        "https://canvas.uw.edu:3000/feeds/calendars/user_abc123.ics",
        "https://canvas.uw.edu:9999/feeds/calendars/user_abc123.ics",
        "https://canvas.uw.edu:1/feeds/calendars/user_abc123.ics",
        "https://canvas.uw.edu:65535/feeds/calendars/user_abc123.ics",
      ];

      ports.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("rejects URLs with empty port", () => {
      const emptyPort = "https://canvas.uw.edu:/feeds/calendars/user_abc123.ics";
      expect(() => validateFeedURL(emptyPort))
        .to.throw("Invalid UW Canvas Calendar Feed URL");
    });

    it("rejects URLs with encoded port numbers", () => {
      const encodedPorts = [
        "https://canvas.uw.edu%3a8080/feeds/calendars/user_abc123.ics",
        "https://canvas.uw.edu%3A80/feeds/calendars/user_abc123.ics",
      ];

      encodedPorts.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });
  });

  describe("Authentication Credential Attacks", () => {
    it("rejects URLs with username and password", () => {
      const credentials = [
        "https://user:pass@canvas.uw.edu/feeds/calendars/user_abc123.ics",
        "https://admin:admin123@canvas.uw.edu/feeds/calendars/user_abc123.ics",
        "https://root:toor@canvas.uw.edu/feeds/calendars/user_abc123.ics",
        "https://user@canvas.uw.edu/feeds/calendars/user_abc123.ics",
      ];

      credentials.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("rejects URLs with encoded credentials", () => {
      const encoded = [
        "https://%75ser:pass@canvas.uw.edu/feeds/calendars/user_abc123.ics",
        "https://user:%70ass@canvas.uw.edu/feeds/calendars/user_abc123.ics",
      ];

      encoded.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("rejects URLs with special characters in credentials", () => {
      const special = [
        "https://user:p@ss@canvas.uw.edu/feeds/calendars/user_abc123.ics",
        "https://user:p#ss@canvas.uw.edu/feeds/calendars/user_abc123.ics",
        "https://user:p%40ss@canvas.uw.edu/feeds/calendars/user_abc123.ics",
      ];

      special.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });
  });

  describe("Query String and Fragment Attacks", () => {
    it("rejects URLs with query parameters", () => {
      const queries = [
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics?token=secret",
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics?redirect=evil.com",
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics?debug=true",
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics?filter=*",
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics?user_id=999",
      ];

      queries.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("rejects URLs with fragments", () => {
      const fragments = [
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics#section",
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics#admin",
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics#/admin/users",
      ];

      fragments.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("rejects URLs with both query and fragment", () => {
      const combined = [
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics?token=x#admin",
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics#section?bypass=true",
      ];

      combined.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("rejects URLs with encoded query/fragment characters", () => {
      const encoded = [
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics%3Ftoken=secret",
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics%23section",
      ];

      encoded.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });
  });

  describe("Path Traversal and Invalid Paths", () => {
    it("rejects URLs with path traversal attempts", () => {
      const traversal = [
        "https://canvas.uw.edu/../admin/feeds/calendars/user_abc123.ics",
        "https://canvas.uw.edu/feeds/calendars/../../etc/passwd",
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics/../../secret",
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics/.",
      ];

      traversal.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("rejects URLs with wrong path structure", () => {
      const wrongPath = [
        "https://canvas.uw.edu/calendars/user_abc123.ics",
        "https://canvas.uw.edu/feeds/user_abc123.ics",
        "https://canvas.uw.edu/feeds/calendars/abc123.ics",
        "https://canvas.uw.edu/feeds/calendar/user_abc123.ics",
        "https://canvas.uw.edu/calendar/calendars/user_abc123.ics",
      ];

      wrongPath.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("rejects URLs with missing .ics extension", () => {
      const missing = [
        "https://canvas.uw.edu/feeds/calendars/user_abc123",
        "https://canvas.uw.edu/feeds/calendars/user_abc123.txt",
        "https://canvas.uw.edu/feeds/calendars/user_abc123.csv",
        "https://canvas.uw.edu/feeds/calendars/user_abc123.json",
      ];

      missing.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("rejects URLs with case variations in path", () => {
      const caseVariations = [
        "https://canvas.uw.edu/FEEDS/calendars/user_abc123.ics",
        "https://canvas.uw.edu/feeds/CALENDARS/user_abc123.ics",
        "https://canvas.uw.edu/feeds/calendars/USER_abc123.ics",
      ];

      caseVariations.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });
  });

  describe("Invalid User ID Formats", () => {
    it("rejects user IDs with forbidden characters", () => {
      const forbidden = [
        "https://canvas.uw.edu/feeds/calendars/user_abc@123.ics",
        "https://canvas.uw.edu/feeds/calendars/user_abc!123.ics",
        "https://canvas.uw.edu/feeds/calendars/user_abc#123.ics",
        "https://canvas.uw.edu/feeds/calendars/user_abc$123.ics",
        "https://canvas.uw.edu/feeds/calendars/user_abc%123.ics",
        "https://canvas.uw.edu/feeds/calendars/user_abc^123.ics",
        "https://canvas.uw.edu/feeds/calendars/user_abc&123.ics",
        "https://canvas.uw.edu/feeds/calendars/user_abc*123.ics",
        "https://canvas.uw.edu/feeds/calendars/user_abc(123).ics",
        "https://canvas.uw.edu/feeds/calendars/user_abc[123].ics",
        "https://canvas.uw.edu/feeds/calendars/user_abc{123}.ics",
        "https://canvas.uw.edu/feeds/calendars/user_abc:123.ics",
        "https://canvas.uw.edu/feeds/calendars/user_abc;123.ics",
        "https://canvas.uw.edu/feeds/calendars/user_abc,123.ics",
      ];

      forbidden.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("rejects user IDs with encoded special characters", () => {
      const encoded = [
        "https://canvas.uw.edu/feeds/calendars/user_abc%40123.ics",
        "https://canvas.uw.edu/feeds/calendars/user_abc%2F123.ics",
        "https://canvas.uw.edu/feeds/calendars/user_abc%3A123.ics",
      ];

      encoded.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("rejects user prefix variations", () => {
      const variations = [
        "https://canvas.uw.edu/feeds/calendars/userid_abc123.ics",
        "https://canvas.uw.edu/feeds/calendars/users_abc123.ics",
        "https://canvas.uw.edu/feeds/calendars/USER_abc123.ics",
        "https://canvas.uw.edu/feeds/calendars/xyz_abc123.ics",
      ];

      variations.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("rejects empty or missing user ID", () => {
      const empty = [
        "https://canvas.uw.edu/feeds/calendars/user_.ics",
        "https://canvas.uw.edu/feeds/calendars/user.ics",
        "https://canvas.uw.edu/feeds/calendars/.ics",
      ];

      empty.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });
  });

  describe("Excessively Long Inputs", () => {
    it("rejects URLs with extremely long user IDs", () => {
      const longId = "a".repeat(10000);
      const url = `https://canvas.uw.edu/feeds/calendars/user_${longId}.ics`;

      expect(() => validateFeedURL(url))
        .to.throw("Invalid UW Canvas Calendar Feed URL");
    });

    it("rejects URLs with extremely long hostname", () => {
      const longHost = "a".repeat(1000) + ".uw.edu";
      const url = `https://${longHost}/feeds/calendars/user_abc123.ics`;

      expect(() => validateFeedURL(url))
        .to.throw("Invalid UW Canvas Calendar Feed URL");
    });

    it("rejects URLs with extremely long path", () => {
      const longPath = "/a/b/".repeat(500);
      const url = `https://canvas.uw.edu${longPath}user_abc123.ics`;

      expect(() => validateFeedURL(url))
        .to.throw("Invalid UW Canvas Calendar Feed URL");
    });

    it("rejects overall excessively long URLs", () => {
      const longQuery = "a=b&".repeat(1000);
      const url = `https://canvas.uw.edu/feeds/calendars/user_abc123.ics?${longQuery}`;

      expect(() => validateFeedURL(url))
        .to.throw("Invalid UW Canvas Calendar Feed URL");
    });
  });

  describe("Null, Undefined, and Invalid Input Types", () => {
    it("rejects null input", () => {
      expect(() => validateFeedURL(null))
        .to.throw();
    });

    it("rejects undefined input", () => {
      expect(() => validateFeedURL(undefined))
        .to.throw();
    });

    it("rejects numeric input", () => {
      expect(() => validateFeedURL(123))
        .to.throw();
    });

    it("rejects boolean input", () => {
      expect(() => validateFeedURL(true))
        .to.throw();
      expect(() => validateFeedURL(false))
        .to.throw();
    });

    it("rejects object input", () => {
      expect(() => validateFeedURL({ url: "https://canvas.uw.edu/feeds/calendars/user_abc123.ics" }))
        .to.throw();
    });

    it("rejects array input", () => {
      expect(() => validateFeedURL(["https://canvas.uw.edu/feeds/calendars/user_abc123.ics"]))
        .to.throw();
    });

    it("rejects empty string", () => {
      expect(() => validateFeedURL(""))
        .to.throw();
    });

    it("rejects whitespace-only string", () => {
      expect(() => validateFeedURL("   "))
        .to.throw();
    });
  });

  describe("Unicode and Encoding Attacks", () => {
    it("rejects URLs with Unicode domain names", () => {
      const unicode = [
        "https://çanvas.uw.edu/feeds/calendars/user_abc123.ics",
        "https://canvas.uw.еdu/feeds/calendars/user_abc123.ics",
      ];

      unicode.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("rejects URLs with Punycode encoding bypass attempts", () => {
      const punycode = [
        "https://xn--canvas-xx1.uw.edu/feeds/calendars/user_abc123.ics",
        "https://xn--canvas.uw.edu/feeds/calendars/user_abc123.ics",
      ];

      punycode.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("rejects URLs with mixed Unicode in path", () => {
      const mixedUnicode = "https://canvas.uw.edu/feeds/calendars/user_abc123™.ics";

      expect(() => validateFeedURL(mixedUnicode))
        .to.throw("Invalid UW Canvas Calendar Feed URL");
    });
  });

  describe("Whitespace and Control Character Attacks", () => {
    it("rejects URLs with carriage return and embedded control characters", () => {
      const control = [
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics\r",
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics\t",
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics\0",
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics\x1f",
      ];

      control.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("accepts URLs with leading/trailing spaces after trim", () => {
      const withSpace = "  https://canvas.uw.edu/feeds/calendars/user_abc123.ics  ";
      const result = validateFeedURL(withSpace);

      expect(result).to.equal("https://canvas.uw.edu/feeds/calendars/user_abc123.ics");
    });

    it("accepts URLs with leading/trailing newline at end (original behavior)", () => {
      const withNewline = "  https://canvas.uw.edu/feeds/calendars/user_abc123.ics  \n";
      const result = validateFeedURL(withNewline);

      expect(result).to.equal("https://canvas.uw.edu/feeds/calendars/user_abc123.ics");
    });
  });

  describe("Double Encoding and Bypass Attempts", () => {
    it("rejects URLs with double percent-encoded characters", () => {
      const doubleEncoded = [
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics%253F",
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics%25%32%46",
      ];

      doubleEncoded.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });

    it("rejects URLs with mixed encoding attacks", () => {
      const mixed = [
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics?token=%73ecret",
        "https://canvas.uw.edu/feeds/calendars/user_%61bc123.ics",
      ];

      mixed.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });
  });

  describe("HTTP Method and Content-Type Confusion", () => {
    it("rejects URLs with httponly flag attempts", () => {
      const httponly = [
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics;httponly",
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics;secure",
      ];

      httponly.forEach(url => {
        expect(() => validateFeedURL(url))
          .to.throw("Invalid UW Canvas Calendar Feed URL");
      });
    });
  });

  describe("Legitimate Canvas URLs Still Work", () => {
    it("accepts valid Canvas feed URLs with standard user IDs", () => {
      const validURLs = [
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics",
        "https://canvas.uw.edu/feeds/calendars/user_XYZ789.ics",
        "https://canvas.uw.edu/feeds/calendars/user_test_id.ics",
        "https://canvas.uw.edu/feeds/calendars/user_test-id.ics",
        "https://canvas.uw.edu/feeds/calendars/user_1a2b3c.ics",
      ];

      validURLs.forEach(url => {
        expect(() => validateFeedURL(url)).to.not.throw();
        expect(validateFeedURL(url)).to.equal(url);
      });
    });

    it("accepts webcal:// URLs and converts them to https://", () => {
      const webcalURLs = [
        "webcal://canvas.uw.edu/feeds/calendars/user_abc123.ics",
        "WEBCAL://canvas.uw.edu/feeds/calendars/user_abc123.ics",
        "WebCal://canvas.uw.edu/feeds/calendars/user_abc123.ics",
      ];

      webcalURLs.forEach(url => {
        const result = validateFeedURL(url);
        expect(result).to.equal("https://canvas.uw.edu/feeds/calendars/user_abc123.ics");
      });
    });

    it("accepts valid URLs with leading/trailing spaces", () => {
      const spacedURLs = [
        "  https://canvas.uw.edu/feeds/calendars/user_abc123.ics",
        "https://canvas.uw.edu/feeds/calendars/user_abc123.ics  ",
        "  https://canvas.uw.edu/feeds/calendars/user_abc123.ics  ",
      ];

      spacedURLs.forEach(url => {
        const result = validateFeedURL(url);
        expect(result).to.equal("https://canvas.uw.edu/feeds/calendars/user_abc123.ics");
      });
    });

    it("accepts URLs with various valid user ID formats", () => {
      const validIDs = [
        "user_a",
        "user_1",
        "user_a1b2c3",
        "user_test123",
        "user_ABC_123",
        "user_test-id",
        "user_a_b_c",
        "user_123-456",
      ];

      validIDs.forEach(id => {
        const url = `https://canvas.uw.edu/feeds/calendars/${id}.ics`;
        const result = validateFeedURL(url);
        expect(result).to.equal(url);
      });
    });
  });
});
