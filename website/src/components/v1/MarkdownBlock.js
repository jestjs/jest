/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import React from 'react';
import ReactMarkdown from 'react-markdown';
import Link from '@docusaurus/Link';

const renderers = {
  a: ({node: _node, ...props}) => <Link {...props} />,
};

export default function MarkdownBlock({children}) {
  return (
    <div>
      <span>
        <ReactMarkdown components={renderers}>{children}</ReactMarkdown>
      </span>
    </div>
  );
}
